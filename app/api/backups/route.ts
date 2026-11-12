import { env } from "cloudflare:workers";
import { requireWorkspaceAccess } from "../../access";

export async function GET(request: Request) {
  const access = await requireWorkspaceAccess(["Admin"]);
  if ("error" in access) return access.error;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS app_state_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payload TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL
  )`).run();
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const backup = await env.DB.prepare("SELECT id, payload, revision, created_at FROM app_state_backups WHERE id = ?").bind(id).first<{id:number; payload:string; revision:number; created_at:string}>();
    if (!backup) return Response.json({error:"Backup not found"},{status:404});
    const fileName = `RNP_Workspace_Backup_r${backup.revision}_${backup.created_at.slice(0,10)}.json`;
    return new Response(backup.payload, {headers:{"content-type":"application/json; charset=utf-8", "content-disposition":`attachment; filename="${fileName}"`, "cache-control":"private, no-store", "x-content-type-options":"nosniff"}});
  }
  const backups = (await env.DB.prepare("SELECT id, revision, created_at as createdAt, created_by as createdBy FROM app_state_backups ORDER BY id DESC LIMIT 100").all()).results;
  return Response.json({backups}, {headers:{"cache-control":"private, no-store"}});
}
