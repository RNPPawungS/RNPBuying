import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
const source=readFileSync('app/api/users/route.ts','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const roles=['Executive','Marketing','Sales','LS','KAM','Head KAM','FA','OPT','Admin'];
function fixture(role='Admin') {
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(email TEXT PRIMARY KEY,name TEXT,role TEXT,status TEXT,created_at TEXT,created_by TEXT,workflow_name TEXT); CREATE TABLE audit_records(ref TEXT,entity_type TEXT,action TEXT,details TEXT,actor TEXT,actor_role TEXT,created_at TEXT); INSERT INTO users VALUES('admin@test','Admin','Admin','Active','old','System',NULL),('sales@test','Original Sales','Sales','Inactive','old','Admin',NULL);`);
 const prepare=sql=>({args:[],bind(...args){this.args=args;return this;},async first(){return db.prepare(sql).get(...this.args);},async run(){return {meta:db.prepare(sql).run(...this.args)};}});
 const env={DB:{prepare,async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}}};
 const access=async allowed=>allowed.includes(role)?{account:{email:'admin@test',name:'Admin',role}}:{error:Response.json({error:'Forbidden'},{status:403})};
 return {db,patch:new Function('env','ROLES','requireWorkspaceAccess',js+';return PATCH;')(env,roles,access)};
}
const request=body=>new Request('https://example.test/api/users',{method:'PATCH',body:JSON.stringify(body)});
const body={email:'sales@test',name:'Updated Sales',role:'KAM'};
test('only Admin can edit and denied writes preserve accounts',async()=>{const {db,patch}=fixture('Sales');assert.equal((await patch(request(body))).status,403);assert.equal(db.prepare('SELECT name FROM users WHERE email=?').get(body.email).name,'Original Sales');db.close();});
test('edit updates the same row and preserves identity, status, metadata and ownership',async()=>{const {db,patch}=fixture();assert.equal((await patch(request(body))).status,200);const row=db.prepare('SELECT rowid,* FROM users WHERE email=?').get(body.email);assert.deepEqual({...row},{rowid:2,email:'sales@test',name:'Updated Sales',role:'KAM',status:'Inactive',created_at:'old',created_by:'Admin',workflow_name:'Original Sales'});assert.equal((await patch(request({...body,name:'Again'}))).status,200);assert.equal(db.prepare('SELECT workflow_name FROM users WHERE email=?').get(body.email).workflow_name,'Original Sales');assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,2);assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,2);db.close();});
test('missing account cannot create a duplicate; invalid keys and extra fields rejected',async()=>{const {db,patch}=fixture();assert.equal((await patch(request({...body,email:'missing@test'}))).status,404);for(const invalid of [{...body,role:'Superadmin'},{...body,status:'Active'},{...body,name:''},{...body,name:'bad\u0000name'}])assert.equal((await patch(request(invalid))).status,400);assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,2);assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,0);db.close();});
test('last active Admin remains protected from demotion',async()=>{const {db,patch}=fixture();assert.equal((await patch(request({email:'admin@test',name:'Renamed',role:'Sales'}))).status,409);assert.equal(db.prepare('SELECT role,name FROM users WHERE email=?').get('admin@test').name,'Admin');assert.equal(db.prepare('SELECT count(*) n FROM audit_records').get().n,0);db.close();});
test('Workspace Accounts has prefilled Edit, unchanged identifiers and no display label panel',()=>{const ui=readFileSync('app/modules.tsx','utf8');assert.match(ui,/>Edit<\/button>/);assert.match(ui,/defaultValue=\{editing.name\}/);assert.match(ui,/defaultValue=\{editing.role\}/);assert.match(ui,/email:editing.email/);assert.doesNotMatch(ui,/Role and Team Display Names|displayLabels|DisplayLabelEntry/);const access=readFileSync('app/access.ts','utf8');assert.match(access,/COALESCE\(workflow_name, name\) as name/);});
