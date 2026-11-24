import type { AppData, RequestItem, TaskItem } from './modules';
export function appendCustomerRequest<T extends {requests:RequestItem[];tasks:TaskItem[]}>(state:T, request:RequestItem, actor:{role:string;name:string}):T {
  if (!['Admin','Sales'].includes(actor.role)) throw new Error('Only Admin or Sales may create Customer Requests.');
  if (!/^REQ-\d{6}-\d{3,}$/.test(request.id??'') || !request.customer?.trim() || !request.destination?.trim() || !Array.isArray(request.items) || !request.items.length || request.items.some(i=>!i.id || !i.name?.trim() || !Number.isFinite(i.quantity) || i.quantity<=0)) throw new Error('A valid Request ID, customer, destination and complete product items are required.');
  if (request.deletedAt || request.status!=='Pending LS Review' || request.items.some(i=>i.reviewStatus && i.reviewStatus!=='Pending')) throw new Error('Only a new pending request can be submitted.');
  const existing=state.requests.find(r=>r.id===request.id);
  if (existing) {
    if(actor.role==='Sales' && existing.sales!==actor.name)throw new Error('This Request ID belongs to another Sales owner. Ask Admin to recover the draft.');
    if (existing.customer!==request.customer || JSON.stringify(existing.items)!==JSON.stringify(request.items)) throw new Error(`${request.id} already exists with different details. No data was overwritten.`);
    return state;
  }
  const saved={...request,sales:actor.role==='Sales'?actor.name:request.sales||actor.name};
  let hash=2166136261;for(const c of saved.id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  const task:TaskItem={id:-(Math.abs(hash|0)+1),role:'LS',type:'review_request',ref:saved.id,requestId:saved.id,title:`Review ${saved.items.length} items for ${saved.destination}`,owner:'LS Queue',age:'just now',priority:'Normal'};
  return {...state,requests:[saved,...state.requests],tasks:[task,...state.tasks.filter(t=>!(t.role==='LS' && (t.requestId??t.ref)===saved.id))]};
}
export async function submitCustomerRequest(request:RequestItem, send:typeof fetch=fetch):Promise<{data:AppData;revision:number}> {
  const response=await send('/api/data',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({request})});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Request was not saved. Your draft has been kept.');
  if(!result.data?.requests?.some((r:RequestItem)=>r.id===request.id) || !(result.lsTask?.role==='LS' && (result.lsTask.requestId??result.lsTask.ref)===request.id))throw new Error('The server did not confirm the request and LS task. Your draft has been kept.');
  return result;
}
