import type { RequestItem } from './modules';
// Only recover active pending requests absent from ALL server IDs, including archives.
// The API may hide other Sales owners' requests; absence from a filtered list is insufficient.
export function pendingRequestDrafts(existing:RequestItem[], local:RequestItem[], shared:RequestItem[], reserved:string[], actor:{role:string;name:string}) {
  const result=existing.filter(draft=>!shared.some(saved=>saved.id===draft.id && saved.customer===draft.customer && JSON.stringify(saved.items)===JSON.stringify(draft.items)));
  const known=new Set(reserved);
  for(const request of local) {
    if(!['Admin','Sales'].includes(actor.role) || (actor.role==='Sales' && request.sales!==actor.name))continue;
    if(request.deletedAt || request.status!=='Pending LS Review' || known.has(request.id) || shared.some(row=>row.id===request.id) || result.some(row=>row.id===request.id))continue;
    result.push(request);
  }
  return result;
}
