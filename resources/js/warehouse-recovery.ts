import type { QuoteItem, RequestItem, TaskItem, WarehouseItem } from "./modules";

export function recoverMissingReceiveItems(
  quotes: QuoteItem[],
  requests: RequestItem[],
  tasks: TaskItem[],
  warehouse: WarehouseItem[],
): WarehouseItem[] {
  const existing = new Set(warehouse.map((item) => item.id));
  const recovered: WarehouseItem[] = [];
  for (const task of tasks) {
    if (task.type !== "warehouse_receive") continue;
    const id = task.warehouseId || task.ref;
    if (!id || existing.has(id)) continue;
    const quote = quotes.find((item) => item.id === task.quoteId);
    if (!quote) continue;
    const itemIndex = Number(id.match(/-(\d+)$/)?.[1]) - 1;
    const goods = quote.lines.filter((line) => line.category === "Goods");
    const title = task.title.replace(/^Accept goods:\s*/i, "").trim();
    const line = (Number.isInteger(itemIndex) && itemIndex >= 0 ? goods[itemIndex] : undefined)
      ?? goods.find((candidate) => candidate.name.trim() === title);
    if (!line) continue;
    const request = requests.find((item) => item.id === quote.requestId);
    recovered.push({
      id,
      customer: quote.customer,
      item: line.name || line.category,
      destination: request?.destination ?? "–",
      arrived: "",
      arrivedISO: "",
      kam: quote.kam || "KAM Queue",
      status: "Awaiting Receipt",
      quoteId: quote.id,
      quantity: line.qty,
    });
    existing.add(id);
  }
  return recovered.length ? [...recovered, ...warehouse] : warehouse;
}

export function mergeFAWarehouse(
  previous: WarehouseItem[],
  incoming: WarehouseItem[],
  changedQuoteIds: Set<string>,
): WarehouseItem[] {
  const scopedIncoming = incoming.filter((item) => item.quoteId && changedQuoteIds.has(item.quoteId));
  if (!scopedIncoming.length) return previous;
  const replacedQuoteIds = new Set(scopedIncoming.map((item) => item.quoteId!));
  return [...scopedIncoming, ...previous.filter((item) => !item.quoteId || !replacedQuoteIds.has(item.quoteId))];
}
