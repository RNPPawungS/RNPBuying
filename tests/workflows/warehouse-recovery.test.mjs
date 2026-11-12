import test from "node:test";
import assert from "node:assert/strict";
import { recoverMissingReceiveItems, mergeFAWarehouse } from "../../resources/js/warehouse-recovery.ts";

const quote = {
  id: "RNP-BY-26-1003-001", requestId: "REQ-1", customer: "Customer", kam: "KAM",
  lines: [
    { category: "Goods", name: "Dental floss", qty: 2 },
    { category: "Goods", name: "Toothbrush", qty: 1 },
    { category: "Service", name: "Shipping", qty: 1 },
  ],
};
const tasks = [{ id: 1, role: "OPT", type: "warehouse_receive", quoteId: quote.id, warehouseId: "WH-EXP-61003001-02", ref: "WH-EXP-61003001-02", title: "Accept goods: Toothbrush", owner: "OPT Queue", age: "just now", priority: "Normal" }];

test("repairs a missing warehouse item from its existing receive task and quote line", () => {
  const recovered = recoverMissingReceiveItems([quote], [{ id: "REQ-1", destination: "Thailand" }], tasks, []);
  assert.equal(recovered.length, 1);
  assert.deepEqual(recovered[0], {
    id: "WH-EXP-61003001-02", customer: "Customer", item: "Toothbrush", destination: "Thailand",
    arrived: "", arrivedISO: "", kam: "KAM", status: "Awaiting Receipt", quoteId: quote.id, quantity: 1,
  });
});

test("does not duplicate existing items or invent an item without a matching quote line", () => {
  const existing = [{ id: "WH-EXP-61003001-02", customer: "Customer", item: "Toothbrush", destination: "Thailand", arrived: "", arrivedISO: "", kam: "KAM", status: "Awaiting Receipt", quoteId: quote.id, quantity: 1 }];
  assert.equal(recoverMissingReceiveItems([quote], [], tasks, existing), existing);
  assert.deepEqual(recoverMissingReceiveItems([], [], tasks, []), []);
});

test("FA saves newly generated warehouse items for changed quotes and keeps unrelated items", () => {
  const prior = [
    { id: "WH-OLD-01", quoteId: "OTHER", status: "In Warehouse" },
    { id: "WH-OLD-02", quoteId: quote.id, status: "Awaiting Receipt" },
  ];
  const generated = [{ id: "WH-NEW-01", quoteId: quote.id, status: "Awaiting Receipt" }];
  assert.deepEqual(mergeFAWarehouse(prior, generated, new Set([quote.id])), [generated[0], prior[0]]);
  assert.equal(mergeFAWarehouse(prior, [], new Set([quote.id])), prior, "an FA save with no warehouse payload must not delete items");
});
