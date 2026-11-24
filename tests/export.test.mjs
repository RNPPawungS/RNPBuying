import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Miniflare } from "miniflare";
import { unzipSync, strFromU8 } from "fflate";

test("built site exports all D1 rows and R2 bytes, with guarded paginated downloads",async()=>{
  const root=path.resolve("dist/server");
  const modules=[];
  for(const name of await readdir(root,{recursive:true})) {
    if(name.endsWith(".js") && name!=="index.js") modules.push({type:"ESModule",path:path.join(root,name),contents:await readFile(path.join(root,name),"utf8")});
  }
  modules.unshift({type:"ESModule",path:path.join(root,"index.js"),contents:await readFile(path.join(root,"index.js"),"utf8")});
  const mf=new Miniflare({host:"127.0.0.1",port:0,modulesRoot:root,modules,
    compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"]});
  try {
    const db=await mf.getD1Database("DB"), bucket=await mf.getR2Bucket("BUCKET");
    for(const name of (await readdir("drizzle")).filter(n=>n.endsWith(".sql")).sort()) {
      for(const stmt of (await readFile("drizzle/"+name,"utf8")).split("--> statement-breakpoint")) {
        if(stmt.trim()) await db.prepare(stmt.trim()).run();
      }
    }
    for(const role of ["Admin","Sales"]) await db.prepare("INSERT INTO users(email,name,role,status,created_at,created_by,workflow_name) VALUES (?,?,?,'Active','2026-01-01','fixture',?)").bind(role+"@example.test",role,role,role).run();
    const payload=JSON.stringify(Object.fromEntries(["requests","quotes","tasks","warehouse","versions","exchangeRates","extraCollection"].map(key=>[key,[{id:key+"1"}]])));
    await db.prepare("INSERT INTO app_state(id,payload,revision,updated_at,updated_by) VALUES(1,?,37,'2026-01-02','fixture')").bind(payload).run();
    await db.prepare("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<107) INSERT INTO app_state_backups(revision,payload,created_at,created_by) SELECT i,?,'2026-01-02','fixture' FROM n").bind(payload).run();
    await db.prepare("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<507) INSERT INTO audit_records(ref,entity_type,action,details,actor,actor_role,created_at) SELECT i,'fixture','Created','','fixture','Admin','2026-01-02' FROM n").run();
    await db.prepare("CREATE TABLE extra_inventory(id INTEGER PRIMARY KEY, name TEXT)").run();
    await db.prepare("INSERT INTO extra_inventory VALUES(1,'Extra table row')").run();
    const files=new Map();
    for(const kind of ["product-image","invoice","payment-slip","fa-transfer-slip","supplier-payment-slip","supplier-document","orphan"]) {
      const key=kind+"/Q-0012/sample.bin";
      const bytes=Buffer.alloc(kind==="invoice"?524288:93,kind.length);
      files.set(key,bytes);
      await bucket.put(key,bytes,{customMetadata:{kind},httpMetadata:{contentType:"application/octet-stream"}});
      if(kind!=="orphan") await db.prepare("INSERT INTO file_records(key,quote_id,kind,file_name,content_type,size,uploaded_at,uploaded_by) VALUES(?,'Q-0012',?,'sample.bin','application/octet-stream',?,'2026-01-02','fixture')").bind(key,kind,bytes.length).run();
    }
    const missing="invoice/Q-0012/missing.bin";
    await db.prepare("INSERT INTO file_records(key,quote_id,kind,file_name,content_type,size,uploaded_at) VALUES(?,'Q-0012','invoice','missing.bin','application/octet-stream',0,'2026-01-02')").bind(missing).run();
    const get=(query="",role="Admin")=>mf.dispatchFetch("http://localhost/api/export"+query,{headers:role?{"oai-authenticated-user-email":role+"@example.test"}:{}});
    assert.equal((await get("","Sales")).status,403);
    assert.equal((await get("",null)).status,401);
    assert.equal((await get("?part=files&limit=0")).status,400);
    assert.equal((await db.prepare("SELECT count(*) n FROM audit_records WHERE ref='export'").first()).n,0);
    const json=(zip,name)=>JSON.parse(strFromU8(zip[name]));
    async function download(query="") {
      const response=await get(query);
      assert.equal(response.status,200);
      assert.equal(response.headers.get("content-type"),"application/zip");
      assert.equal(response.headers.get("cache-control"),"private, no-store");
      assert.match(response.headers.get("content-disposition"),/rnp-export-\d{8}-\d{6}\.zip/);
      const zip=unzipSync(new Uint8Array(await response.arrayBuffer()));
      const manifest=json(zip,"manifest.json");
      assert.deepEqual(manifest.missingObjects,[missing]);
      assert.equal(manifest.exportedBy,"Admin@example.test");
      assert.equal(manifest.nextCursor,response.headers.get("x-export-next-cursor"));
      return {zip,manifest};
    }
    const counts={};
    for(const {name} of (await db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()).results) counts[name]=/^_cf_/i.test(name) ? null : (await db.prepare('SELECT COUNT(*) n FROM "'+name+'"').first()).n;
    const {zip,manifest}=await download();
    assert.deepEqual(manifest.tables,counts);
    assert.deepEqual(Object.fromEntries(json(zip,"db/_tables.json").map(t=>[t.name,t.rowCount])),counts);
    for(const [name,n] of Object.entries(counts)) if(n!==null) assert.equal(json(zip,"db/"+name+".json").length,n);
    const state=json(zip,"db/app_state.json")[0];
    assert.equal(state.payload,payload);
    assert.deepEqual(state.payload_parsed,JSON.parse(payload));
    assert.equal(manifest.appStateRevision,37);
    assert.equal(manifest.collections.extraCollection,1);
    assert.ok(json(zip,"db/users.json").every(row=>row.workflow_name));
    const audits=json(zip,"db/audit_records.json");assert.deepEqual(audits.map(a=>a.id),audits.map(a=>a.id).sort((a,b)=>a-b));
    function verifyFiles(z) {
      const rows=json(z,"r2/objects.json");
      for(const row of rows) {
        assert.equal(row.zipPath,"files/"+row.key);
        assert.deepEqual(Buffer.from(z[row.zipPath]),files.get(row.key));
        assert.equal(row.sha256,createHash("sha256").update(z[row.zipPath]).digest("hex"));
        assert.equal(row.size,z[row.zipPath].length);
        assert.equal(row.httpMetadata.contentType,"application/octet-stream");
        assert.equal(row.customMetadata.kind,row.key.split("/")[0]);
        assert.equal(row.hasFileRecord,!row.key.startsWith("orphan/"));
      }
      return rows.map(r=>r.key);
    }
    assert.equal(verifyFiles(zip).length,files.size);
    assert.equal(manifest.files.total,7);
    assert.equal(manifest.files.totalBytes,[...files.values()].reduce((s,b)=>s+b.length,0));
    const dbOnly=await download("?part=db");assert.ok(Object.keys(dbOnly.zip).every(n=>n==="manifest.json" || n.startsWith("db/")));
    const pages=[];let cursor=null;
    do {
      const page=await download("?part=files&limit=2"+(cursor?"&cursor="+encodeURIComponent(cursor):""));
      assert.ok(!Object.keys(page.zip).some(n=>n.startsWith("db/")));
      assert.ok(page.manifest.files.total<=2);
      pages.push(...verifyFiles(page.zip));cursor=page.manifest.nextCursor;
    } while(cursor);
    assert.deepEqual(pages.sort(),[...files.keys()].sort());
    assert.equal((await db.prepare("SELECT count(*) n FROM audit_records WHERE ref='export' AND actor='Admin@example.test' AND action='Data exported'").first()).n,6);
    console.log("Verified tables",counts,"; 7 exact file payloads and hashes, 1 orphan, 1 missing, 4 pages, 6 successful audits.");
  } finally {await mf.dispose();}
});

