import { env } from "cloudflare:workers";
import { getChatGPTUser } from "./chatgpt-auth";

export const ROLES = ["Admin", "Marketing", "Executive", "Sales", "LS", "KAM", "Head KAM", "FA", "OPT"] as const;
export type AccessRole = typeof ROLES[number];
const OWNER_EMAIL = "preeyanath.forwork@gmail.com";

export async function ensureUsersTable() {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`INSERT OR IGNORE INTO users (email, name, role, status, created_at, created_by)
    VALUES (?, ?, 'Admin', 'Active', ?, 'System')`).bind(OWNER_EMAIL, "Preeyanath B.", new Date().toISOString()).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS audit_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
}

export async function requireWorkspaceAccess(allowedRoles?: readonly AccessRole[], { initialize = true } = {}) {
  const user = await getChatGPTUser();
  if (!user) return { error: Response.json({ error:"Sign in required" }, {status:401}) } as const;
  if (initialize) await ensureUsersTable();
  const account = await env.DB.prepare("SELECT email, COALESCE(workflow_name, name) as name, role, status FROM users WHERE lower(email) = lower(?)").bind(user.email).first<{email:string; name:string; role:AccessRole; status:string}>();
  if (!account || account.status !== "Active") return { error: Response.json({ error:"Your RNP account is not active. Ask an Admin to add your email." }, {status:403}) } as const;
  if (allowedRoles && !allowedRoles.includes(account.role)) return { error: Response.json({ error:"You do not have permission for this action." }, {status:403}) } as const;
  return { user, account } as const;
}
