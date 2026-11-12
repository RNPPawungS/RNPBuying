import type { AppData } from './modules';
export async function saveShipment(current:AppData,warehouseId:string,revision:number,send:typeof fetch=fetch){
  const response=await send(`/api/warehouse/${encodeURIComponent(warehouseId)}/ship`,{method:'POST',headers:{'content-type':'application/json','x-app-revision':String(revision)}});
  const result=await response.json() as {ok?:boolean;revision?:number;data?:AppData;error?:string};
  if(!response.ok||!result.ok||!result.data||!Number.isInteger(result.revision))throw new Error(result.error??'Shipment save was not confirmed.');
  return {next:{...result.data,audit:current.audit},revision:result.revision!};
}
