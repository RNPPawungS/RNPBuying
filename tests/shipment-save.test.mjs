import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { atomicSaveStatements } from '../app/atomic-save.ts';
import { saveShipment } from '../app/save-shipment.ts';

const fixture = () => ({requests:[],quotes:[{id:'Q1',fulfilmentStatus:'In Warehouse'}],warehouse:[{id:'W1',quoteId:'Q1',status:'In Warehouse'},{id:'W2',quoteId:'Q1',status:'In Warehouse'}],tasks:[{id:1,type:'warehouse_ship',warehouseId:'W1'},{id:2,type:'warehouse_ship',warehouseId:'W2'}],versions:[],exchangeRates:[{currency:'USD',thbPerUnit:36}],audit:[{details:'history'}]});
const ok = async () => Response.json({ok:true,revision:2});

test('shipment waits for server acknowledgment and never mutates existing UI data', async () => {
  const data=fixture(), before=JSON.stringify(data);
  let finish, settled=false;
  const response=new Promise(resolve=>{finish=resolve;});
  const saving=saveShipment(data,'W1',1,()=>response).then(result=>{settled=true;return result;});
  await Promise.resolve();
  assert.equal(settled,false); assert.equal(JSON.stringify(data),before);
  finish(Response.json({ok:true,revision:2}));
  const result=await saving;
  assert.equal(result.next.warehouse[0].status,'Shipped');
  assert.equal(result.next.warehouse[1].status,'In Warehouse');
  assert.equal(result.next.quotes[0].fulfilmentStatus,'Partially Shipped');
  assert.deepEqual(result.next.tasks.map(x=>x.id),[2]);
  assert.equal(JSON.stringify(data),before);
});
test('network cancellation, conflict and server failure do not report success', async () => {
  for(const send of [async()=>{throw new Error('canceled');},async()=>Response.json({error:'Conflict'},{status:409}),async()=>Response.json({error:'Failure'},{status:500}),async()=>Response.json({ok:true})]) {
    const data=fixture(); await assert.rejects(saveShipment(data,'W1',1,send));
    assert.equal(data.warehouse[0].status,'In Warehouse'); assert.equal(data.tasks.length,2);
  }
});
test('retry after reload and final item shipment preserve unrelated data and fixed rates', async () => {
  let {next}=await saveShipment(fixture(),'W1',1,ok);
  ({next}=await saveShipment(next,'W2',2,async()=>Response.json({ok:true,revision:3})));
  assert.equal(next.tasks.length,0); assert.equal(next.quotes[0].fulfilmentStatus,'Shipped');
  const again=await saveShipment(next,'W2',3,async()=>Response.json({ok:true,revision:4}));
  assert.equal(again.next.warehouse.length,2); assert.deepEqual(again.next.exchangeRates,next.exchangeRates);
});
test('unreceived goods cannot be shipped, and audit history is not sent as payload', async () => {
  const data=fixture(); data.warehouse[0].status='Awaiting Receipt';
  await assert.rejects(saveShipment(data,'W1',1,()=>assert.fail('must not send')));
  await saveShipment(fixture(),'W1',1,async(_,request)=>{
    const body=JSON.parse(request.body); assert.deepEqual(body.audit,[]); assert.equal(body.exchangeRates.length,1);
    assert.equal(request.headers['x-app-revision'],'1'); return ok();
  });
});

function database() {
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE app_state(id INTEGER PRIMARY KEY,payload TEXT,revision INTEGER,updated_at TEXT,updated_by TEXT);
    CREATE TABLE app_state_backups(id INTEGER PRIMARY KEY,payload TEXT,revision INTEGER,created_at TEXT,created_by TEXT);
    CREATE TABLE audit_records(id INTEGER PRIMARY KEY,ref TEXT,entity_type TEXT,action TEXT,details TEXT,actor TEXT,actor_role TEXT,created_at TEXT);
    INSERT INTO app_state VALUES(1,'old',1,'before','admin');`);
  return db;
}
const input=()=>({existing:true,revision:1,previous:'old',payload:'shipped',at:'now',email:'admin',name:'Admin',role:'Admin',audit:[{ref:'W1',entityType:'warehouse',action:'Status changed',details:'In Warehouse → Shipped'}]});
function batch(db,plan) { db.exec('BEGIN'); try {const results=plan.map(({sql,args})=>db.prepare(sql).run(...args));db.exec('COMMIT');return results;}catch(error){db.exec('ROLLBACK');throw error;} }
test('state, backup and audit commit together; stale writer makes zero changes', () => {
  const db=database(); batch(db,atomicSaveStatements(input()));
  assert.equal(db.prepare('SELECT payload FROM app_state').get().payload,'shipped');
  assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM app_state_backups').get().n,1);
  const result=batch(db,atomicSaveStatements({...input(),payload:'stale'}));
  assert.equal(result.at(-1).changes,0);
  assert.equal(db.prepare('SELECT payload FROM app_state').get().payload,'shipped');
  assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,1); db.close();
});
test('failure during audit rolls back all writes', () => {
  const db=database(); db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_records BEGIN SELECT RAISE(ABORT,'audit failed'); END;");
  assert.throws(()=>batch(db,atomicSaveStatements(input())),/audit failed/);
  assert.equal(db.prepare('SELECT payload FROM app_state').get().payload,'old');
  assert.equal(db.prepare('SELECT count(*) n FROM app_state_backups').get().n,0); db.close();
});
test('first save is atomic and repeated initial writer cannot duplicate audit', () => {
  const db=database(); db.exec('DELETE FROM app_state');
  const plan=atomicSaveStatements({...input(),existing:false,revision:0});
  batch(db,plan); const again=batch(db,plan);
  assert.equal(again.at(-1).changes,0); assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,1); db.close();
});
