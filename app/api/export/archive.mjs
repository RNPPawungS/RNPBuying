import { Zip, ZipPassThrough, strToU8 } from "fflate";

const MAX32 = 0xffffffff;
const safeIdentifier = name => '"' + name.replaceAll('"','""') + '"';
const credentialField = /(?:password|passwd|secret|credential|(?:oauth|access|refresh|session|bearer|auth|api)[_-]?(?:token|key|cookie)|private[_-]?key|authorization|^token$|^cookies?$|^sessions?$)/i;

function safePath(key) {
  const parts=key.split("/");
  if (parts.some(part=>/^\.env(?:$|\.)|^id_(?:rsa|ed25519)$|\.(?:pem|p12|pfx|key)$/i.test(part))) throw new Error("Credential file requires review before export.");
  if (!key || /[\\\x00-\x1f]/.test(key) || key.split("/").some(part => !part || part==="." || part==="..")) {
    throw new Error("An object name cannot safely be represented as an extraction path.");
  }
}

function checkFields(value) {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (credentialField.test(key)) throw new Error("Credential-bearing fields require review before export.");
    if (typeof child==="string" && /^\s*[\[{]/.test(child) && key!=="payload") {
      let nested;
      try { nested=JSON.parse(child); } catch { /* ordinary text */ }
      if(nested) checkFields(nested);
    } else checkFields(child);
  }
}

function encode(value) { return strToU8(JSON.stringify(value)); }

// fflate emits synchronously. Drain each push into the response before reading
// more input so a slow download also slows D1 and R2 reads.
function archiveWriter(writer) {
  let pending = [], bytes = 0, entries = 0;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    bytes += chunk.length;
    if (bytes >= MAX32) throw new Error("ZIP32 limit reached. Use a smaller export part.");
    pending.push(chunk);
  });
  async function drain() {
    for (const chunk of pending) await writer.write(chunk);
    pending = [];
  }
  function entry(name) {
    if (++entries >= 65535) throw new Error("Too many ZIP entries. Use file pages.");
    const file = new ZipPassThrough(name);
    zip.add(file);
    return async (chunk, last=false) => { file.push(chunk, last); await drain(); };
  }
  return {
    entry,
    json: async (name,value) => entry(name)(encode(value),true),
    async array(name, rows) {
      const push=entry(name);
      await push(strToU8("["));
      let count=0;
      for await (const row of rows) {
        if (count++) await push(strToU8(","));
        await push(encode(row));
      }
      await push(strToU8("]"),true);
      return count;
    },
    async finish() { zip.end(); await drain(); },
  };
}

async function schema(db) {
  const {results} = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  const tables = [];
  for (const {name} of results) {
    if (/^_cf_/i.test(name)) { tables.push({name,n:null,internal:true}); continue; }
    safePath(name);
    if (name.includes("/") || name==="_tables" || credentialField.test(name)) throw new Error("Table requires review before export.");
    const table=safeIdentifier(name);
    const columns=(await db.prepare("PRAGMA table_info("+table+")").all()).results;
    if (columns.some(c=>credentialField.test(c.name))) throw new Error("Credential-bearing table requires review.");
    const primary=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>safeIdentifier(c.name));
    const order=name==="audit_records" ? '"id"' : primary.length ? primary.join(",") : "rowid";
    const {n}=await db.prepare("SELECT COUNT(*) AS n FROM "+table).first();
    tables.push({name,table,order,n});
  }
  return tables;
}

async function* rowsOf(db, t, stateCallback) {
  // Individual D1 rows (notably historical snapshots) can approach 2 MB.
  const size=t.name.startsWith("app_state") ? 4 : 32;
  for (let offset=0; offset<t.n; offset+=size) {
    const limit=Math.min(size,t.n-offset);
    const {results}=await db.prepare("SELECT * FROM "+t.table+" ORDER BY "+t.order+" LIMIT ? OFFSET ?").bind(limit,offset).all();
    if(results.length!==limit) throw new Error("Database changed during export. Retry.");
    for (const row of results) {
      checkFields(row);
      if (typeof row.payload==="string" && ["app_state","app_state_backups"].includes(t.name)) {
        const parsed=JSON.parse(row.payload);
        checkFields(parsed);
        if(t.name==="app_state") {
          if(row.id===1) stateCallback(row,parsed);
          yield {...row,payload_parsed:parsed};
          continue;
        }
      }
      yield row;
    }
  }
}

async function* listPages(bucket, options) {
  let cursor=options.cursor;
  do {
    const page=await bucket.list({...options,cursor});
    yield page;
    if(!page.truncated) break;
    if(!page.cursor || page.cursor===cursor) throw new Error("Invalid R2 continuation.");
    cursor=page.cursor;
  } while(true);
}

async function copyObject(bucket, listed, archive, kind) {
  safePath(listed.key);
  if(listed.size>=MAX32) throw new Error("Object exceeds the ZIP32 file-size limit.");
  const object=await bucket.get(listed.key,{onlyIf:{etagMatches:listed.etag}});
  if(!object?.body || object.version!==listed.version) throw new Error("R2 object changed during export. Retry.");
  checkFields(object.customMetadata);
  const path="files/"+object.key;
  const push=archive.entry(path);
  let sha, size=0;
  if (object.size<=65536) {
    const data=new Uint8Array(await object.arrayBuffer());
    size=data.length;
    sha=await crypto.subtle.digest("SHA-256",data);
    await push(data,true);
  } else {
    // WebCrypto digest takes a whole BufferSource. Workers' DigestStream
    // hashes large objects incrementally from the same bytes sent to the ZIP.
    const digest=new crypto.DigestStream("SHA-256");
    const hash=digest.getWriter();
    const reader=object.body.getReader();
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if(done) break;
        size+=value.length;
        await hash.write(value);
        await push(value);
      }
      await hash.close();
      sha=await digest.digest;
      await push(new Uint8Array(0),true);
    } finally { await reader.cancel().catch(()=>{}); hash.releaseLock(); }
  }
  if(size!==object.size) throw new Error("R2 length mismatch.");
  return {key:object.key,size,etag:object.etag,uploaded:object.uploaded.toISOString(),
    contentType:object.httpMetadata?.contentType??null,httpMetadata:object.httpMetadata??{},
    customMetadata:object.customMetadata??{},sha256:Array.from(new Uint8Array(sha),v=>v.toString(16).padStart(2,"0")).join(""),
    zipPath:path,hasFileRecord:kind!==undefined};
}

export function parseOptions(url) {
  const q=new URL(url).searchParams, part=q.get("part")??"all";
  const cursor=q.get("cursor")||undefined, raw=q.get("limit")??"200";
  if(!["all","db","files"].includes(part) || (part!=="files" && (q.has("cursor") || q.has("limit"))) ||
     !/^[1-9]\d*$/.test(raw) || Number(raw)>1000) throw new Error("Use part=db or part=files with a limit of 1–1000.");
  return {part,cursor,limit:Number(raw)};
}

export async function createExport(env, email, options) {
  const db=env.DB, bucket=env.BUCKET, {part,limit,cursor}=options;
  const tables=await schema(db);
  const names=new Set(tables.map(t=>t.name));
  const current=names.has("app_state") ? await db.prepare("SELECT revision,updated_at,payload FROM app_state WHERE id=1").first() : null;
  const at=new Date(), iso=at.toISOString(), stamp=iso.slice(0,10).replaceAll("-","")+"-"+iso.slice(11,19).replaceAll(":","");
  const firstPage=part==="files" ? await bucket.list({cursor,limit,include:["customMetadata","httpMetadata"]}) : null;
  const nextCursor=firstPage?.truncated ? firstPage.cursor : null;
  const manifest={format:"rnp-sites-export/1",exportedAt:iso,exportedBy:email,
    appStateRevision:current?.revision??0,appStateUpdatedAt:current?.updated_at??"",
    tables:Object.fromEntries(tables.map(t=>[t.name,t.n])),collections:{},
    files:{total:0,totalBytes:0,byKind:Object.create(null)},missingObjects:[],part,nextCursor};
  const state=JSON.parse(current?.payload??"{}");
  for(const [k,v] of Object.entries(state)) if(Array.isArray(v)) manifest.collections[k]=v.length;
  const stream=new TransformStream(), writer=stream.writable.getWriter();
  async function produce() {
    const archive=archiveWriter(writer), records=new Map(), index=[];
    // Only keys and kinds are retained for reconciliation, never object bodies.
    const fileTable=tables.find(t=>t.name==="file_records");
    for(const table of tables) {
      if(table.internal || (part==="files" && table!==fileTable)) continue;
      async function* collect() {
        for await(const row of rowsOf(db,table,(r)=>{if(r.revision!==manifest.appStateRevision) throw new Error("Workspace revision changed. Retry.");})) {
          if(table===fileTable) records.set(row.key,row.kind);
          yield row;
        }
      }
      if(part!=="files") await archive.array("db/"+table.name+".json",collect());
      else for await(const _ of collect()) { /* record keys only */ }
    }
    if(part!=="files") {
      await archive.json("db/_tables.json",tables.map(t=>({name:t.name,rowCount:t.n,...(t.internal ? {unavailable:"D1 platform-internal table"} : {})})));
      for(const name of ["app_state","app_state_backups","users","audit_records","file_records"]) {
        if(!names.has(name)) await archive.json("db/"+name+".json",[]);
      }
    }
    const missing=new Set(records.keys());
    if(part!=="db") {
      const pages=firstPage ? [firstPage] : listPages(bucket,{limit:200,include:["customMetadata","httpMetadata"]});
      for await(const page of pages) for(const listed of page.objects) {
        const kind=records.get(listed.key);
        const row=await copyObject(bucket,listed,archive,kind);
        index.push(row);
        missing.delete(row.key);
        const group=kind??listed.customMetadata?.kind??listed.key.split("/")[0];
        manifest.files.total++;
        manifest.files.totalBytes+=row.size;
        manifest.files.byKind[group]=(manifest.files.byKind[group]??0)+1;
      }
      await archive.array("r2/objects.json",index);
    }
    // A missing file_records key is a bucket-wide claim. Pages outside the
    // requested range are checked by listing names only; no extra bodies are read.
    if(part!=="all" && missing.size) {
      for await(const page of listPages(bucket,{limit:1000})) {
        for(const row of page.objects) missing.delete(row.key);
        if(!missing.size) break;
      }
    }
    manifest.missingObjects=[...missing].sort();
    if(names.has("app_state")) {
      const latest=await db.prepare("SELECT revision FROM app_state WHERE id=1").first();
      if((latest?.revision??0)!==manifest.appStateRevision) throw new Error("Workspace changed during export. Retry.");
    }
    await archive.json("manifest.json",manifest);
    await archive.finish();
    await db.prepare("INSERT INTO audit_records(ref,entity_type,action,details,actor,actor_role,created_at) VALUES ('export','system','Data exported',?,?,'Admin',?)")
      .bind(part+" rev "+manifest.appStateRevision+", "+manifest.files.total+" files",email,new Date().toISOString()).run();
    await writer.close();
  }
  void produce().catch(async()=>{await writer.abort(new Error("Export interrupted. Retry or choose a smaller part.")).catch(()=>{});});
  const headers={"Content-Type":"application/zip","Content-Disposition":'attachment; filename="rnp-export-'+stamp+'.zip"',
    "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
  if(nextCursor) headers["X-Export-Next-Cursor"]=nextCursor;
  return new Response(stream.readable,{headers});
}

