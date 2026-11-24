import type { AppData } from "./modules";

export async function saveShipment(current: AppData, warehouseId: string, revision: number, send: typeof fetch = fetch) {
  const item = current.warehouse.find((row) => row.id === warehouseId);
  if (!item) throw new Error("Warehouse item not found. Refresh before retrying.");
  if (item.status !== "In Warehouse" && item.status !== "Shipped") throw new Error("Accept the goods before marking them as shipped.");
  const warehouse = current.warehouse.map((row) => row.id === warehouseId ? {...row,status:"Shipped",shippedAt:row.shippedAt??(row.status==="Shipped"?undefined:new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Bangkok"}))} : row);
  const related = item.quoteId ? warehouse.filter((row) => row.quoteId === item.quoteId) : [];
  const quotes = current.quotes.map((quote) => quote.id === item.quoteId && related.length ? {...quote,fulfilmentStatus:related.every((row) => row.status === "Shipped") ? "Shipped" : "Partially Shipped"} : quote);
  const next = {...current, warehouse, quotes, tasks:current.tasks.filter((task) => !(task.type === "warehouse_ship" && task.warehouseId === warehouseId))};
  // Audit is server-owned; do not send the entire history on every save.
  const response = await send("/api/data", {method:"PUT",headers:{"content-type":"application/json","x-app-revision":String(revision)},body:JSON.stringify({...next,audit:[]})});
  const result = await response.json() as {ok?:boolean; revision?:number; error?:string};
  if (!response.ok || !result.ok || !Number.isInteger(result.revision) || result.revision! <= revision) throw new Error(result.error ?? "Shipment save was not confirmed.");
  return {next, revision:result.revision!};
}
