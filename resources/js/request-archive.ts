type Row = Record<string, unknown> & { id?: string | number; deletedAt?: unknown; sales?: unknown };
type State = { requests: Row[]; quotes: Row[]; tasks: Row[]; warehouse: Row[]; [key: string]: unknown };
type Actor = { role: string; name: string; email: string };
export const isArchivedRequest = (request: {deletedAt?: unknown}) => Boolean(request.deletedAt);
export const canArchiveRequest = (request: {sales?: unknown}, actor: {role:string; name:string}) => actor.role === "Admin" || (actor.role === "Sales" && request.sales === actor.name);
const refers = (value: unknown, id: string): boolean => {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(item => refers(item,id));
  return Object.entries(value).some(([key,item]) => (["requestId","requestID","request_id","ref","requestIds"].includes(key) && (Array.isArray(item) ? item.includes(id) : String(item) === id)) || refers(item,id));
};
export function requestInUse(state: State, id: string): boolean {
  return Object.entries(state).some(([collection,rows]) => {
    if (["requests","audit","customers","reservedRequestIds"].includes(collection) || !Array.isArray(rows)) return false;
    return rows.some(row => {
      if (collection === "tasks" && ["review_request","create_quote"].includes(row.type)) return false;
      return refers(row,id);
    });
  });
}
export function archiveRequest(state: State, id: string, action: "archive" | "restore", actor: Actor, at: string) {
  const request = state.requests.find(row => row.id === id);
  if (!request) throw new Error("Customer Request not found. Refresh before retrying.");
  if (action === "restore" ? actor.role !== "Admin" : !canArchiveRequest(request,actor)) throw new Error("Only Admin or the request's Sales owner may archive it. Only Admin may restore it.");
  if (action === "archive" && requestInUse(state,id)) throw new Error(`${id} is in use by a linked Quotation or downstream record and cannot be archived.`);
  if (action === "archive" && isArchivedRequest(request)) throw new Error(`${id} is already archived.`);
  if (action === "restore" && !isArchivedRequest(request)) throw new Error(`${id} is not archived.`);
  const nextRequest = action === "archive"
    ? {...request,deletedAt:at,deletedBy:actor.email}
    : {...request,deletedAt:null,deletedBy:null,restoredAt:at,restoredBy:actor.email};
  return {state:{...state,requests:state.requests.map(row => row.id === id ? nextRequest : row)},audit:{ref:id,entityType:"requests",action:action === "archive" ? "Archived" : "Restored",details:JSON.stringify({requestId:id,deletedAt:nextRequest.deletedAt,deletedBy:nextRequest.deletedBy,...(action === "restore" ? {previousDeletedAt:request.deletedAt,previousDeletedBy:request.deletedBy,restoredAt:at,restoredBy:actor.email} : {})})}};
}
// Ordinary saves cannot erase requests, forge archive metadata, or edit archives.
export function protectRequestArchives(previous: State, next: State) {
  const restored = [...next.requests];
  for (const old of previous.requests) {
    const row = restored.find(item => item.id === old.id);
    if (!row) {
      if (!isArchivedRequest(old)) throw new Error(`Use Archive to remove ${old.id}; hard deletion is not allowed.`);
      restored.push(old);
    } else if (isArchivedRequest(old) && JSON.stringify(row) !== JSON.stringify(old)) throw new Error(`Archived request ${old.id} cannot be edited. Admin must restore it first.`);
    else if (["deletedAt","deletedBy","restoredAt","restoredBy"].some(key => JSON.stringify(row[key]) !== JSON.stringify(old[key]))) throw new Error("Use the archive/restore action to change archive metadata.");
  }
  for (const row of restored) if (!previous.requests.some(old => old.id === row.id) && ["deletedAt","deletedBy","restoredAt","restoredBy"].some(key => row[key] != null)) throw new Error("New requests cannot contain archive metadata.");
  const archivedIds = new Set(previous.requests.filter(isArchivedRequest).map(row => row.id));
  const preservedTasks = previous.tasks.filter(row => archivedIds.has(row.requestId as string) || archivedIds.has(row.ref as string));
  const result = {...next,requests:restored,tasks:[...next.tasks.map(row => preservedTasks.find(old => old.id === row.id) ?? row),...preservedTasks.filter(old => !next.tasks.some(row => row.id === old.id))]};
  for (const row of restored.filter(isArchivedRequest)) if (requestInUse(result,String(row.id))) throw new Error(`Archived request ${row.id} cannot be used in downstream records. Restore it first.`);
  return result;
}
export function activeRequestData<T extends {requests: {id?:string|number; deletedAt?: unknown}[]; tasks:{ref?:unknown; requestId?:unknown}[]}>(data:T):T {
  const archived = new Set<unknown>(data.requests.filter(isArchivedRequest).map(row => row.id));
  return {...data,requests:data.requests.filter(row => !isArchivedRequest(row)),tasks:data.tasks.filter(row => !archived.has(row.requestId ?? "") && !archived.has(row.ref ?? ""))};
}
