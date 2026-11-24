import { env } from "cloudflare:workers";
import { ROLES, requireWorkspaceAccess } from "../../access";

export async function GET() {
  const access = await requireWorkspaceAccess();
  if ("error" in access) return access.error;
  const users = access.account.role === "Admin" ? (await env.DB.prepare("SELECT email, name, role, status, created_at, created_by FROM users ORDER BY name").all()).results : [];
  return Response.json({ current:{email:access.account.email, name:access.account.name, role:access.account.role, status:access.account.status}, users }, {headers:{"cache-control":"private, no-store"}});
}

export async function POST(request: Request) {
  const access = await requireWorkspaceAccess(["Admin"]);
  if ("error" in access) return access.error;
  const body = await request.json() as {email?:string; name?:string; role?:string; status?:string};
  const email = body.email?.trim().toLowerCase();
  const name = body.name?.trim();
  const role = body.role;
  const status = body.status === "Inactive" ? "Inactive" : "Active";
  if (!email || !email.includes("@") || !name || !role || !ROLES.includes(role as typeof ROLES[number])) return Response.json({error:"Valid name, email and role are required."},{status:400});
  await env.DB.prepare(`INSERT INTO users (email, name, role, status, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET name=excluded.name, role=excluded.role, status=excluded.status`)
    .bind(email, name, role, status, new Date().toISOString(), access.account.email).run();
  await env.DB.prepare("INSERT INTO audit_records (ref, entity_type, action, details, actor, actor_role, created_at) VALUES (?, 'users', 'Account updated', ?, ?, ?, ?)")
    .bind(email, `${name} · ${role} · ${status}`, access.account.name, access.account.role, new Date().toISOString()).run();
  return Response.json({ok:true});
}

export async function DELETE(request: Request) {
  const access = await requireWorkspaceAccess(["Admin"]);
  if ("error" in access) return access.error;
  const body = await request.json() as {email?:string};
  const email = body.email?.trim().toLowerCase();
  if (!email || !email.includes("@")) return Response.json({error:"Valid user email is required."},{status:400});
  if (email === access.account.email.toLowerCase()) return Response.json({error:"You cannot delete the account you are currently using."},{status:400});
  const target = await env.DB.prepare("SELECT email, name, role, status, created_by FROM users WHERE lower(email) = lower(?)").bind(email).first<{email:string; name:string; role:string; status:string; created_by:string}>();
  if (!target) return Response.json({error:"User account not found."},{status:404});
  if (target.created_by === "System") return Response.json({error:"The system owner account cannot be deleted."},{status:400});
  if (target.role === "Admin" && target.status === "Active") {
    const activeAdmins = await env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE role = 'Admin' AND status = 'Active'").first<{total:number}>();
    if ((activeAdmins?.total ?? 0) <= 1) return Response.json({error:"The last active Admin cannot be deleted."},{status:400});
  }
  await env.DB.prepare("DELETE FROM users WHERE lower(email) = lower(?)").bind(email).run();
  await env.DB.prepare("INSERT INTO audit_records (ref, entity_type, action, details, actor, actor_role, created_at) VALUES (?, 'users', 'Account deleted', ?, ?, ?, ?)")
    .bind(email, `${target.name} · ${target.role}`, access.account.name, access.account.role, new Date().toISOString()).run();
  return Response.json({ok:true});
}

export async function PATCH(request: Request) {
  const access = await requireWorkspaceAccess(["Admin"]);
  if ("error" in access) return access.error;
  let body: {email:string; name:string; role:string};
  try {
    const value = await request.json() as Record<string,unknown>;
    if (!value || Object.keys(value).some(key => !["email","name","role"].includes(key)) || typeof value.email !== "string" || typeof value.name !== "string" || typeof value.role !== "string") throw new Error();
    body = {email:value.email.trim().toLowerCase(),name:value.name.trim(),role:value.role};
    if (!body.email || !body.name || body.name.length>120 || /[\u0000-\u001f\u007f]/.test(body.name) || !ROLES.includes(body.role as typeof ROLES[number])) throw new Error();
  } catch { return Response.json({error:"Valid existing email, full name and role are required. Only name and role may be edited."},{status:400}); }
  const target = await env.DB.prepare("SELECT email, name, role, status FROM users WHERE lower(email) = lower(?)").bind(body.email).first<{email:string; name:string; role:string; status:string}>();
  if (!target) return Response.json({error:"Account not found. Refresh the account list; editing cannot create accounts."},{status:404});
  const at = new Date().toISOString();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE users SET workflow_name = COALESCE(workflow_name, name), name = ?, role = ?
      WHERE email = ? AND name = ? AND role = ? AND status = ?
      AND (role != 'Admin' OR status != 'Active' OR ? = 'Admin' OR (SELECT COUNT(*) FROM users WHERE role = 'Admin' AND status = 'Active') > 1)`)
      .bind(body.name,body.role,target.email,target.name,target.role,target.status,body.role),
    env.DB.prepare(`INSERT INTO audit_records (ref, entity_type, action, details, actor, actor_role, created_at)
      SELECT ?, 'users', 'Account edited', ?, ?, ?, ? WHERE changes() = 1`)
      .bind(target.email,JSON.stringify({before:{name:target.name,role:target.role},after:{name:body.name,role:body.role},status:target.status}),access.account.name,access.account.role,at),
  ]);
  if (!results[0].meta.changes) return Response.json({error:"Account changed since it was loaded, or this change would remove the last active Admin. Refresh and retry."},{status:409});
  return Response.json({ok:true});
}
