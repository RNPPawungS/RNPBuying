import {requestStages} from '../app/dashboard-quote-metrics.ts';
import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const code=ts.transpileModule(await readFile(new URL("../app/request-archive.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {archiveRequest,protectRequestArchives,activeRequestData,canArchiveRequest}=await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const at="2026-10-06T07:00:00.000Z";
const actor=(role,name="Sales A")=>({role,name,email:`${role}@example.com`});
const fixture=()=>({requests:[{id:"REQ-1",sales:"Sales A",customerId:"C-1",status:"LS Confirmed",lsNote:"Retain",items:[{reviewStatus:"Approved",reviewHistory:["Reviewed"],productImageKey:"attachment.png"}]},{id:"REQ-2",sales:"Sales B"}],quotes:[],tasks:[{id:1,ref:"REQ-1",requestId:"REQ-1",type:"create_quote"},{id:2,ref:"REQ-2",type:"review_request"}],warehouse:[],customers:[{id:"C-1",name:"Customer"}],payments:[],audit:[{ref:"REQ-1",action:"Reviewed"}]});
test("Admin and Sales owner may archive; all other roles and owners are denied",()=>{
 for(const a of [actor("Admin","Admin"),actor("Sales")]) assert.equal(archiveRequest(fixture(),"REQ-1","archive",a,at).state.requests[0].deletedAt,at);
 for(const role of ["Marketing","Executive","LS","KAM","Head KAM","FA","OPT"]) assert.throws(()=>archiveRequest(fixture(),"REQ-1","archive",actor(role),at),/Only Admin/);
 assert.throws(()=>archiveRequest(fixture(),"REQ-1","archive",actor("Sales","Sales B"),at),/Only Admin/);
});
test("every quotation status, downstream records and nested links block archiving",()=>{
 for(const status of ["Draft","Pending Head KAM","Closed - Not Paid","Customer Accepted"]){const state=fixture();state.quotes.push({id:"Q-1",requestId:"REQ-1",status});assert.throws(()=>archiveRequest(state,"REQ-1","archive",actor("Admin"),at),/in use/);}
 for(const [collection,row] of [["warehouse",{requestId:"REQ-1"}],["payments",{request_id:"REQ-1"}],["orders",{details:{requestIds:["REQ-1"]}}],["tasks",{ref:"REQ-1",type:"record_payment"}]]){const state=fixture();state[collection]??=[];state[collection].push(row);assert.throws(()=>archiveRequest(state,"REQ-1","archive",actor("Admin"),at),/in use/);}
});
test("archive changes only metadata, preserves customer/attachments/LS/task history and logs trusted actor",()=>{
 const state=fixture(),before=structuredClone(state);const change=archiveRequest(state,"REQ-1","archive",actor("Sales"),at);
 assert.deepEqual(state,before);
 assert.deepEqual(change.state,{...state,requests:[{...state.requests[0],deletedAt:at,deletedBy:"Sales@example.com"},state.requests[1]]});
 assert.deepEqual(JSON.parse(change.audit.details),{requestId:"REQ-1",deletedAt:at,deletedBy:"Sales@example.com"});
 assert.equal(change.audit.action,"Archived");
});
test("only Admin restores the previous workflow without rebuilding or duplicating tasks",()=>{
 const archived=archiveRequest(fixture(),"REQ-1","archive",actor("Sales"),at).state;
 for(const role of ["Sales","LS","KAM","Marketing","Executive","FA","OPT","Head KAM"]) assert.throws(()=>archiveRequest(archived,"REQ-1","restore",actor(role),at),/Only Admin/);
 const restored=archiveRequest(archived,"REQ-1","restore",actor("Admin"),at);
 assert.equal(restored.state.requests[0].deletedAt,null);
 assert.equal(restored.state.requests[0].status,"LS Confirmed");
 assert.deepEqual(restored.state.tasks,fixture().tasks);
 assert.equal(JSON.parse(restored.audit.details).previousDeletedBy,"Sales@example.com");
 assert.throws(()=>archiveRequest(restored.state,"REQ-1","restore",actor("Admin"),at),/not archived/);
});
test("active projection removes archived requests and their tasks but does not mutate storage",()=>{
 const state=archiveRequest(fixture(),"REQ-1","archive",actor("Admin"),at).state;
 const active=activeRequestData(state);
 assert.deepEqual(active.requests.map(r=>r.id),["REQ-2"]);
 assert.deepEqual(active.tasks.map(r=>r.id),[2]);
 assert.equal(state.requests.length,2);assert.equal(state.tasks.length,2);
 assert.equal(active.customers,state.customers);
});
test("ordinary saves reject hard deletion, forged metadata, edits to archives and new downstream links",()=>{
 const state=fixture();assert.throws(()=>protectRequestArchives(state,{...state,requests:[state.requests[1]]}),/hard deletion/);
 assert.throws(()=>protectRequestArchives(state,{...state,requests:[{...state.requests[0],deletedAt:at},state.requests[1]]}),/archive\/restore/);
 const archived=archiveRequest(state,"REQ-1","archive",actor("Admin"),at).state;
 assert.throws(()=>protectRequestArchives(archived,{...archived,requests:[{...archived.requests[0],status:"Changed"},archived.requests[1]]}),/cannot be edited/);
 assert.throws(()=>protectRequestArchives(archived,{...archived,quotes:[{id:"Q-1",requestId:"REQ-1"}]}),/cannot be used/);
 assert.throws(()=>protectRequestArchives(state,{...state,requests:[...state.requests,{id:"FORGED",deletedBy:"fake"}]}),/archive metadata/);
});
test("filtered role saves retain hidden archived records and tasks, without reordering unchanged tasks",()=>{
 const archived=archiveRequest(fixture(),"REQ-1","archive",actor("Admin"),at).state;
 assert.deepEqual(protectRequestArchives(archived,archived),archived);
 const merged=protectRequestArchives(archived,activeRequestData(archived));
 assert.deepEqual(merged.requests.find(r=>r.id==="REQ-1"),archived.requests[0]);
 assert.deepEqual(merged.tasks.find(r=>r.id===1),archived.tasks[0]);
 assert.deepEqual(merged.customers,archived.customers);
});

const atomicCode=ts.transpileModule(await readFile(new URL("../app/atomic-save.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {atomicSaveStatements}=await import(`data:text/javascript;base64,${Buffer.from(atomicCode).toString("base64")}`);
const routeSource=ts.transpileModule(await readFile(new URL("../app/api/data/route.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText.replace(/^import[^;]+;\s*/gm,"").replace(/export (async )?function/g,"$1function");
function routeHarness(account,state=fixture(),revision=4,casChanges=1){
 const batches=[];
 const DB={prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async run(){return {};},async all(){return {results:sql.includes("PRAGMA")?[{name:"revision"}]:[]};},async first(){return {payload:JSON.stringify(state),revision};}};},async batch(statements){batches.push(statements);return statements.map(()=>({meta:{changes:casChanges}}));}};
 const access=async (roles)=>roles&&!roles.includes(account.role)?{error:Response.json({error:"Permission denied"},{status:403})}:{account};
 const routes=new Function("env","requireWorkspaceAccess","archiveRequest","protectRequestArchives","canArchiveRequest","activeRequestData","atomicSaveStatements","requestStages",routeSource+"; return {PATCH,PUT,GET};")({DB},access,archiveRequest,protectRequestArchives,canArchiveRequest,activeRequestData,atomicSaveStatements,requestStages);
 return {routes,batches};
}
const actionRequest=(action="archive",revision=4)=>new Request("https://example.com/api/data",{method:"PATCH",headers:{"content-type":"application/json","x-app-revision":String(revision)},body:JSON.stringify({requestId:"REQ-1",action,deletedBy:"forged",deletedAt:"forged"})});
test("server action checks role, owner, links and revision before any business write",async()=>{
 for(const [account,state,revision,status] of [[actor("LS"),fixture(),4,403],[actor("Sales","Sales B"),fixture(),4,403],[actor("Admin"),{...fixture(),quotes:[{requestId:"REQ-1"}]},4,409],[actor("Admin"),fixture(),3,409],[actor("Sales"),archiveRequest(fixture(),"REQ-1","archive",actor("Admin"),at).state,4,403]]){
  const h=routeHarness(account,state);const response=await h.routes.PATCH(actionRequest(account.role==="Sales"&&state.requests[0].deletedAt?"restore":"archive",revision));assert.equal(response.status,status);assert.equal(h.batches.length,0);
 }
});
test("server commits trusted metadata, backup and audit together and acknowledges only CAS success",async()=>{
 for(const changes of [1,0]){
  const h=routeHarness(actor("Sales"),fixture(),4,changes);const response=await h.routes.PATCH(actionRequest());assert.equal(response.status,changes?200:409);assert.equal(h.batches.length,1);
  const batch=h.batches[0];const saved=JSON.parse(batch.at(-1).args[0]);assert.equal(saved.requests[0].deletedBy,"Sales@example.com");assert.notEqual(saved.requests[0].deletedAt,"forged");assert.deepEqual(saved.requests[0].items,fixture().requests[0].items);assert.deepEqual(saved.customers,fixture().customers);assert.deepEqual(saved.tasks,fixture().tasks);
  assert.match(batch[0].sql,/app_state_backups/);assert.ok(batch.some(row=>row.sql.includes("audit_records")));assert.match(batch.at(-1).sql,/revision = \?/);
 }
});
test("non-Admin reads exclude archives and archived task queues; Admin can retrieve archives",async()=>{
 const state=archiveRequest(fixture(),"REQ-1","archive",actor("Admin"),at).state;
 for(const role of ["Admin","Sales","LS","KAM","Marketing","Head KAM"]){const h=routeHarness(actor(role),state);const response=await h.routes.GET();const {data}=await response.json();assert.equal(data.requests.some(r=>r.id==="REQ-1"),role==="Admin");if(role!=="Admin")assert.ok(!data.tasks.some(t=>t.ref==="REQ-1"));assert.ok(data.reservedRequestIds.includes("REQ-1"));}
});
