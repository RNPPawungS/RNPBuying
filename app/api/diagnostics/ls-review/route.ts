import { env } from "cloudflare:workers";
import { requireWorkspaceAccess } from "../../../access";

// Read-only, Admin-only investigation: bounded request metadata, never full snapshots.
export async function GET() {
  const access = await requireWorkspaceAccess(["Admin"]);
  if ("error" in access) return access.error;
  const current = await env.DB.prepare("SELECT revision, updated_at, json_extract(payload, '$.requests') AS requests, json_extract(payload, '$.tasks') AS tasks FROM app_state WHERE id=1").first<{revision:number;updated_at:string;requests:string;tasks:string}>();
  const backups = (await env.DB.prepare(`SELECT b.revision, b.created_at, json_extract(r.value,'$.id') AS requestId, json_extract(r.value,'$.status') AS status FROM app_state_backups b, json_each(b.payload,'$.requests') r WHERE json_extract(r.value,'$.id') IN ('REQ-261030-001','REQ-261029-001') ORDER BY b.revision DESC LIMIT 20`).all()).results;
  const audit = (await env.DB.prepare("SELECT ref,action,details,actor_role,created_at FROM audit_records WHERE ref IN ('REQ-261030-001','REQ-261029-001') ORDER BY id DESC LIMIT 20").all()).results;
  return Response.json({revision:current?.revision,updatedAt:current?.updated_at,requests:JSON.parse(current?.requests??'[]').map((r:any)=>({id:r.id,status:r.status,deletedAt:r.deletedAt,items:r.items?.length})),tasks:JSON.parse(current?.tasks??'[]').map((t:any)=>({id:t.id,role:t.role,type:t.type,requestId:t.requestId,ref:t.ref})),backups,audit},{headers:{'cache-control':'private, no-store'}});
}
