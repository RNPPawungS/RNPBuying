import type { TaskItem, WarehouseItem } from "./modules";

export const shipmentKey = (item: WarehouseItem) => item.quoteId ? `quote:${item.quoteId}` : `item:${item.id}`;

export function shipmentGroups(items: WarehouseItem[]) {
  const groups = new Map<string, WarehouseItem[]>();
  for (const item of items) {
    const key = shipmentKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].flatMap(([key, rows]) => {
    const ready = rows.filter((item) => item.status === "In Warehouse");
    const shipped = rows.filter((item) => item.status === "Shipped");
    const pending = rows.filter((item) => item.status !== "Shipped");
    if (!pending.length || (!ready.length && !shipped.length)) return [];
    const dates = ready.map((item) => Date.parse(item.arrivedISO)).filter(Number.isFinite);
    return [{key, rows, ready, shipped, pending, oldest: dates.length ? Math.min(...dates) : null,
      status: ready.length ? (shipped.length ? "Partially Shipped" : "Ready to Ship") : "Awaiting Receipt"}];
  }).sort((a, b) => (a.oldest ?? Infinity) - (b.oldest ?? Infinity) || a.key.localeCompare(b.key));
}

export function taskQueueCount(tasks: TaskItem[], items: WarehouseItem[], includeShipments: boolean) {
  return tasks.filter((task) => task.type !== "warehouse_ship").length + (includeShipments ? shipmentGroups(items).length : 0);
}
