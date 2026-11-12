type AuditRow = { ref: string; entityType: string; action: string; details: string };
type SaveInput = { existing: boolean; revision: number; previous: string; payload: string; at: string; email: string; name: string; role: string; audit: AuditRow[] };

// D1 batch executes these statements in one transaction. Every side effect is
// guarded by the old revision, and the CAS update is last: stale writers do nothing.
export function atomicSaveStatements(input: SaveInput) {
  const guard = input.existing ? "EXISTS (SELECT 1 FROM app_state WHERE id = 1 AND revision = ?)" : "NOT EXISTS (SELECT 1 FROM app_state WHERE id = 1)";
  const guardArgs = input.existing ? [input.revision] : [];
  const statements: {sql: string; args: (string | number)[]}[] = [];
  if (input.existing) statements.push({sql:`INSERT INTO app_state_backups (payload, revision, created_at, created_by) SELECT ?, ?, ?, ? WHERE ${guard}`, args:[input.previous,input.revision,input.at,input.email,...guardArgs]});
  if (input.existing) statements.push({sql:`DELETE FROM app_state_backups WHERE id NOT IN (SELECT id FROM app_state_backups ORDER BY id DESC LIMIT 100) AND ${guard}`,args:guardArgs});
  statements.push({sql:`INSERT INTO audit_records (ref, entity_type, action, details, actor, actor_role, created_at)
    SELECT json_extract(value, '$.ref'), json_extract(value, '$.entityType'), json_extract(value, '$.action'), json_extract(value, '$.details'), ?, ?, ? FROM json_each(?) WHERE ${guard}`,
    args:[input.name,input.role,input.at,JSON.stringify(input.audit),...guardArgs]});
  statements.push(input.existing
    ? {sql:"UPDATE app_state SET payload = ?, revision = ?, updated_at = ?, updated_by = ? WHERE id = 1 AND revision = ?", args:[input.payload,input.revision+1,input.at,input.email,input.revision]}
    : {sql:"INSERT INTO app_state (id, payload, revision, updated_at, updated_by) SELECT 1, ?, 1, ?, ? WHERE NOT EXISTS (SELECT 1 FROM app_state WHERE id = 1)", args:[input.payload,input.at,input.email]});
  return statements;
}
