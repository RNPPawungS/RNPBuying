import type { QuoteItem, RequestItem, TaskItem, WarehouseItem } from "./modules";

export function supplierDocumentsTask(quoteId: string, owner: string, id: number): TaskItem {
  return { id, role: "KAM", title: "Submit supplier documents for payment", ref: quoteId, quoteId, owner: owner || "KAM Queue", age: "just now", priority: "Urgent", type: "submit_supplier_documents" };
}

export function canReturnSupplierFundsToKAM(quote: QuoteItem | undefined, tasks: TaskItem[], task: TaskItem, warehouse: Array<{quoteId?: string}> = []): boolean {
  if (!quote || task.type !== "release_supplier_funds" || (task.quoteId ?? task.ref) !== quote.id) return false;
  if (quote.paymentStatus !== "Verified" || !["Payment Verified", "Awaiting Supplier Funding"].includes(quote.fulfilmentStatus ?? "")) return false;
  if (quote.supplierFundingRoute || quote.supplierFundingAmount != null || quote.supplierFundingDate || quote.faTransferSlip || quote.faTransferSlipKey) return false;
  if (quote.supplierPaymentMethod || quote.supplierPaymentAmount != null || quote.supplierPaymentSlip || quote.supplierPaymentSlipKey || quote.supplierPaymentSlips?.length) return false;
  if (["Supplier Paid by FA", "Funds Transferred to KAM", "Goods Ordered"].includes(quote.procurementStatus ?? "")) return false;
  if (tasks.some((item) => item.type === "submit_supplier_documents" && (item.quoteId ?? item.ref) === quote.id)) return false;
  if (tasks.some((item) => item.type === "purchase_goods" && (item.quoteId ?? item.ref) === quote.id)) return false;
  if (warehouse.some((item) => item.quoteId === quote.id)) return false;
  return true;
}

export function returnSupplierFundsToKAM(quotes: QuoteItem[], tasks: TaskItem[], taskId: number, nextTaskId: number, actor: string, at: string, warehouse: Array<{quoteId?: string}> = []) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task || task.type !== "release_supplier_funds") throw new Error("The FA supplier funding task is no longer available. Refresh and try again.");
  const quoteId = task.quoteId ?? task.ref;
  const quote = quotes.find((item) => item.id === quoteId);
  if (!canReturnSupplierFundsToKAM(quote, tasks, task, warehouse)) throw new Error("This order is no longer eligible to return to KAM. Check its payment and supplier funding status.");
  const updatedQuotes = quotes.map((item) => item.id === quoteId ? {
    ...item,
    procurementStatus: "Awaiting Supplier Documents",
    fulfilmentStatus: "Awaiting Supplier Documents",
    procurementReassignedAt: at,
    procurementReassignedBy: actor,
  } : item);
  const kamTask = supplierDocumentsTask(quoteId, quote?.kam ?? "KAM Queue", nextTaskId);
  const updatedTasks = [kamTask, ...tasks.filter((item) => item.type !== "release_supplier_funds" || (item.quoteId ?? item.ref) !== quoteId)];
  return { quotes: updatedQuotes, tasks: updatedTasks };
}

export function submitSupplierDocuments(quotes: QuoteItem[], tasks: TaskItem[], taskId: number, files: Array<{fileName:string;fileKey:string}>, requestedAmount: number, nextTaskId: number) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task || task.type !== "submit_supplier_documents") throw new Error("Supplier document task is no longer available. Refresh and try again.");
  if (!files.length) throw new Error("At least one supplier document is required.");
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) throw new Error("Enter the total supplier amount shown on the documents.");
  const quoteId = task.quoteId ?? task.ref;
  const quote = quotes.find((item) => item.id === quoteId);
  if (!quote) throw new Error("The related quotation could not be found.");
  const existing = quote.supplierDocuments ?? [];
  const merged = [...existing, ...files].filter((file, index, all) => all.findIndex((candidate) => candidate.fileKey === file.fileKey) === index);
  const updatedQuotes = quotes.map((item) => item.id === quoteId ? { ...item, supplierDocuments: merged, supplierRequestedAmount: requestedAmount, procurementStatus: "Supplier Documents Submitted", fulfilmentStatus: "Awaiting Supplier Funding" } : item);
  const releaseTask: TaskItem = { id: nextTaskId, role: "FA", title: "Release funds for supplier purchase", ref: quoteId, quoteId, owner: "FA Queue", age: "just now", priority: "Urgent", type: "release_supplier_funds" };
  const updatedTasks = [releaseTask, ...tasks.filter((item) => item.id !== taskId && !(item.type === "release_supplier_funds" && (item.quoteId ?? item.ref) === quoteId))];
  return { quotes: updatedQuotes, tasks: updatedTasks };
}

// Keep already-created legacy procurement tasks actionable; newly released funds
// go straight to OPT through releaseSupplierFundsToOPT below.
export function recordSupplierPayment(quote: QuoteItem | undefined, details: {method:string;amount:number;supplierPaymentSlips:Array<{fileName:string;fileKey:string}>}) {
  if (!quote) throw new Error("The related quotation could not be found.");
  if (!Number.isFinite(details.amount) || details.amount <= 0) throw new Error("Enter the total amount actually paid to the supplier.");
  if (quote.supplierFundingRoute === "Transfer to KAM" && !details.supplierPaymentSlips.length) {
    throw new Error("Supplier payment evidence is required because FA transferred the funds to KAM.");
  }
  const slips = details.supplierPaymentSlips;
  return {
    supplierPaymentMethod: details.method,
    supplierPaymentAmount: details.amount,
    supplierPaymentSlips: slips.length ? slips : quote.supplierPaymentSlips,
    supplierPaymentSlip: slips[0]?.fileName ?? quote.supplierPaymentSlip,
    supplierPaymentSlipKey: slips[0]?.fileKey ?? quote.supplierPaymentSlipKey,
  };
}

export function releaseSupplierFundsToOPT(
  quotes: QuoteItem[],
  tasks: TaskItem[],
  requests: RequestItem[],
  warehouse: WarehouseItem[],
  taskId: number,
  details: {route:"Direct to Supplier"|"Transfer to KAM";amount:number;date:string;note:string;fileName?:string;fileKey?:string},
  nextTaskId: number,
) {
  const task = tasks.find((item) => item.id === taskId);
  if (!task || task.type !== "release_supplier_funds") throw new Error("The FA supplier funding task is no longer available. Refresh and try again.");
  const quoteId = task.quoteId ?? task.ref;
  const quote = quotes.find((item) => item.id === quoteId);
  if (!quote) throw new Error("The related quotation could not be found.");
  if (!Number.isFinite(details.amount) || details.amount <= 0) throw new Error("Enter a positive amount to release.");
  if (details.route === "Transfer to KAM" && !details.fileKey) throw new Error("Upload transfer evidence when money is transferred to KAM.");
  const request = requests.find((item) => item.id === quote.requestId);
  const expectedItems: WarehouseItem[] = quote.lines.filter((line) => line.category === "Goods").map((line, index) => ({
    id:"WH-EXP-" + quoteId.replace(/[^A-Z0-9]/gi, "").slice(-8) + "-" + String(index + 1).padStart(2,"0"),
    customer:quote.customer,
    item:line.name || line.category,
    destination:request?.destination ?? "–",
    arrived:"",
    arrivedISO:"",
    kam:quote.kam || "KAM Queue",
    status:"Awaiting Receipt",
    quoteId,
    quantity:line.qty,
  }));
  const optTasks: TaskItem[] = expectedItems.map((item, index) => ({
    id:nextTaskId + index,
    role:"OPT",
    title:"Accept goods: " + item.item,
    ref:item.id,
    owner:"OPT Queue",
    age:"just now",
    priority:"Normal",
    type:"warehouse_receive",
    quoteId,
    warehouseId:item.id,
  }));
  const updatedQuote = {
    ...quote,
    supplierFundingRoute:details.route,
    supplierFundingAmount:details.amount,
    supplierFundingDate:details.date,
    supplierFundingNote:details.note,
    faTransferSlip:details.fileName,
    faTransferSlipKey:details.fileKey,
    procurementStatus:details.route === "Transfer to KAM" ? "Funds Transferred to KAM" : "Supplier Paid by FA",
    fulfilmentStatus:expectedItems.length ? "Awaiting Warehouse Receipt" : "Goods Ordered",
  };
  return {
    quotes:quotes.map((item) => item.id === quoteId ? updatedQuote : item),
    tasks:[...optTasks, ...tasks.filter((item) => item.id !== taskId && !(item.type === "purchase_goods" && (item.quoteId ?? item.ref) === quoteId))],
    warehouse:[...expectedItems, ...warehouse.filter((item) => item.quoteId !== quoteId)],
  };
}
