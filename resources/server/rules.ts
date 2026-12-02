import { requestStages, dashboardPaymentVerified } from "../js/dashboard-quote-metrics";
import { quotationCategoryValue } from "../js/quotation-pricing";
import { appendCustomerRequest } from "../js/request-intake";
import { discountError, quotationPricing, quotedCurrencyTotal } from "../js/quotation-pricing";
import type { QuoteItem } from "../js/modules";
import { archiveRequest, protectRequestArchives, canArchiveRequest, activeRequestData } from "../js/request-archive";
import { generateInvoice, validateGeneratedInvoice } from "../js/generated-invoice";
import { invoiceFields } from "../js/invoice-currency";
import { mergeFAWarehouse } from "../js/warehouse-recovery";

const COLLECTIONS = ["requests", "quotes", "tasks", "warehouse", "versions", "exchangeRates"] as const;
const EMPTY_DATA = { requests: [], quotes: [], tasks: [], warehouse: [], versions: [], exchangeRates: [], audit: [] };

type Entity = Record<string, unknown> & { id?: string | number; status?: string; fulfilmentStatus?: string; deletedAt?: unknown; sales?: unknown; requestId?: unknown; ref?: unknown };
type AppPayload = Record<(typeof COLLECTIONS)[number], Entity[]> & { audit?: unknown[] };
type AccessRole = import("../js/modules").UserRole;
type Account = { email: string; name: string; role: AccessRole; status: string };

function businessPayload(value: unknown): AppPayload {
  const source = (value && typeof value === "object" ? value : {}) as Partial<AppPayload>;
  return {
    ...source,
    requests: Array.isArray(source.requests) ? source.requests : [],
    quotes: Array.isArray(source.quotes) ? source.quotes : [],
    tasks: Array.isArray(source.tasks) ? source.tasks : [],
    warehouse: Array.isArray(source.warehouse) ? source.warehouse : [],
    versions: Array.isArray(source.versions) ? source.versions : [],
    exchangeRates: Array.isArray(source.exchangeRates) ? source.exchangeRates : [],
  };
}

function visiblePayload(payload: AppPayload, account: Account): AppPayload {
  if (account.role !== "Admin") payload = activeRequestData(payload);
  if (["Admin", "Marketing", "Executive", "KAM"].includes(account.role)) return payload;
  const ownTasks = payload.tasks.filter((task) => task.role === account.role);
  const withStages = (requests: Entity[]) => requests.map((r) => ({...r, currentStages: requestStages(payload.quotes.filter((q) => q.requestId === r.id) as unknown as QuoteItem[])}));
  if (account.role === "Sales") return { ...EMPTY_DATA, requests: withStages(payload.requests.filter((item) => item.sales === account.name)), tasks: ownTasks };
  if (account.role === "LS") return { ...EMPTY_DATA, requests: withStages(payload.requests), tasks: ownTasks };
  if (account.role === "Head KAM") return { ...EMPTY_DATA, requests: payload.requests, quotes: payload.quotes, tasks: ownTasks };
  if (account.role === "FA") {
    const linked = new Set(payload.quotes.map((q) => q.requestId));
    const requests = payload.requests.filter((r) => linked.has(r.id)).map(({id,customer,customerId,phone,email,source,destination,status,createdISO}) => ({id,customer,customerId,phone,email,source,destination,status,createdISO,items:[]}));
    return { ...EMPTY_DATA, requests, quotes: payload.quotes, tasks: ownTasks };
  }
  if (account.role === "OPT") return { ...EMPTY_DATA, quotes: payload.quotes, warehouse: payload.warehouse, tasks: ownTasks };
  return businessPayload(EMPTY_DATA);
}

function stableReviewTaskId(requestId: string) {
  let hash = 2166136261;
  for (const character of requestId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return -(Math.abs(hash | 0) + 1);
}

function restorePendingReviewTasks(payload: AppPayload): AppPayload {
  const missingTasks = payload.requests.filter((request) =>
    !request.deletedAt && request.status === "Pending LS Review" &&
    !payload.tasks.some((task) => task.role === "LS" && (task.type === "review_request" || !task.type) && String(task.requestId ?? task.ref) === String(request.id))
  ).map((request) => ({
    id: stableReviewTaskId(String(request.id)),
    role: "LS",
    title: `Review ${Array.isArray(request.items) ? request.items.length : 0} items for ${request.destination ?? "destination not set"}`,
    ref: String(request.id),
    requestId: String(request.id),
    owner: "LS Queue",
    age: "just now",
    priority: "Normal",
    type: "review_request",
  }));
  return missingTasks.length ? {...payload, tasks:[...missingTasks, ...payload.tasks]} : payload;
}

function differentIds(before: Entity[], after: Entity[]) {
  const prior = new Map(before.map((item) => [String(item.id), JSON.stringify(item)]));
  const next = new Map(after.map((item) => [String(item.id), JSON.stringify(item)]));
  const ids = new Set<string>();
  for (const [id, value] of next) if (prior.get(id) !== value) ids.add(id);
  for (const id of prior.keys()) if (!next.has(id)) ids.add(id);
  return ids;
}

function mergeTaskActions(previous: Entity[], incoming: Entity[], role: AccessRole, actionRefs: Set<string>) {
  const allowed = (task: Entity) => task.role === role || [task.ref, task.quoteId, task.requestId, task.warehouseId]
    .some((value) => value != null && actionRefs.has(String(value)));
  return [...previous.filter((task) => task.role !== role && !incoming.some(row => row.id === task.id && allowed(row))), ...incoming.filter(allowed)];
}

function mergeForRole(previous: AppPayload, incoming: AppPayload, account: Account): AppPayload {
  const role = account.role;
  if (role === "Admin") return {...previous,...incoming};
  if (role === "Executive") return previous;
  if (role === "Marketing" || role === "KAM") {
    const closedRequests = new Set<unknown>();
    const requests = previous.requests.map(old => {
      const row = incoming.requests.find(item => item.id === old.id);
      if (!row || old.deletedAt || old.status === "Cancelled" || row.status !== "Cancelled" || !row.closureReason || previous.quotes.some(q => q.requestId === old.id)) return old;
      closedRequests.add(old.id);
      return {...old,status:"Cancelled",closureReason:row.closureReason,closureDetails:row.closureDetails,closedAt:row.closedAt,closedBy:account.name};
    });
    if (role === "KAM") return {...previous,requests,quotes:incoming.quotes,tasks:incoming.tasks,warehouse:incoming.warehouse};
    const closedQuotes = new Set<unknown>();
    const quotes = previous.quotes.map(old => {
      const row = incoming.quotes.find(item => item.id === old.id);
      if (!row || old.status === "Cancelled" || row.status !== "Cancelled" || !row.orderClosureReason) return old;
      closedQuotes.add(old.id);
      return {...old,status:"Cancelled",fulfilmentStatus:"Order Cancelled",orderClosureReason:row.orderClosureReason,orderClosureDetails:row.orderClosureDetails,orderClosedAt:row.orderClosedAt,orderClosedBy:account.name,updated:row.updated,updatedISO:row.updatedISO,reconciliationStatus:old.paymentStatus === "Verified" ? old.reconciliationStatus : "Closed - Cancelled"};
    });
    for (const q of quotes) if (closedQuotes.has(q.id) && q.requestId && !quotes.some(other => other.requestId === q.requestId && other.status !== "Cancelled" && !other.status?.startsWith("Closed -"))) closedRequests.add(q.requestId);
    const tasks = previous.tasks.filter(t => !closedQuotes.has(t.quoteId) && !closedQuotes.has(t.ref) && !closedRequests.has(t.requestId) && !closedRequests.has(t.ref));
    return {...previous,requests,quotes,tasks};
  }
  const result = { ...previous };
  const actionRefs = new Set<string>();
  if (role === "Sales") {
    const ownPrevious = previous.requests.filter((item) => item.sales === account.name);
    const ownIncoming = incoming.requests.filter((item) => item.sales === account.name).map(({currentStages, ...request}) => request);
    differentIds(ownPrevious, ownIncoming).forEach((id) => actionRefs.add(id));
    result.requests = [...previous.requests.filter((item) => item.sales !== account.name), ...ownIncoming];
  } else if (role === "LS") {
    differentIds(previous.requests, incoming.requests).forEach((id) => actionRefs.add(id));
    result.requests = incoming.requests.map(({currentStages, ...request}) => request);
  } else if (role === "Head KAM" || role === "FA") {
    differentIds(previous.quotes, incoming.quotes).forEach((id) => actionRefs.add(id));
    result.quotes = incoming.quotes;
    if (role === "FA") result.warehouse = mergeFAWarehouse(previous.warehouse as never[], incoming.warehouse as never[], actionRefs);
  } else if (role === "OPT") {
    const changedWarehouseIds = differentIds(previous.warehouse, incoming.warehouse);
    changedWarehouseIds.forEach((id) => actionRefs.add(id));
    incoming.warehouse.filter((item) => changedWarehouseIds.has(String(item.id))).forEach((item) => { if (item.quoteId) actionRefs.add(String(item.quoteId)); });
    result.warehouse = incoming.warehouse;
    result.quotes = previous.quotes.map((quote) => {
      if (!actionRefs.has(String(quote.id))) return quote;
      const related = incoming.warehouse.filter((item) => String(item.quoteId) === String(quote.id));
      const fulfilmentStatus = related.length && related.every((item) => item.status === "Shipped") ? "Shipped" : related.some((item) => item.status === "Shipped") ? "Partially Shipped" : related.length && related.every((item) => item.status !== "Awaiting Receipt") ? "In Warehouse" : related.some((item) => item.status !== "Awaiting Receipt") ? "Partially Received" : quote.fulfilmentStatus;
      return {...quote, fulfilmentStatus};
    });
  }
  result.tasks = mergeTaskActions(previous.tasks, incoming.tasks, role, actionRefs);
  return result;
}

function changes(before: Entity[], after: Entity[]) {
  const previous = new Map(before.map((item) => [String(item.id), item]));
  const next = new Map(after.map((item) => [String(item.id), item]));
  const result: Array<{ref:string; action:string; details:string}> = [];
  for (const [id, item] of next) {
    const old = previous.get(id);
    if (!old) result.push({ref:id, action:"Created", details:item.status ?? item.fulfilmentStatus ?? "New record"});
    else if (JSON.stringify(old) !== JSON.stringify(item)) {
      if (old.orderClosureReason !== item.orderClosureReason || old.orderClosureDetails !== item.orderClosureDetails) {
        if (old.status === item.status && (old.status === "Cancelled" || old.status?.startsWith("Closed -") || ["Order Cancelled","Order Closed"].includes(String(old.fulfilmentStatus)))) {
          const describe = (record: Entity) => [record.orderClosureReason ?? record.customerNonPaymentReason ?? "Unspecified", record.orderClosureDetails].filter(Boolean).join(" · ");
          result.push({ref:id, action:"Cancellation edited", details:`${describe(old)} → ${describe(item)}`});
          continue;
        }
      }
      const from = old.status ?? old.fulfilmentStatus ?? "Updated";
      const to = item.status ?? item.fulfilmentStatus ?? "Updated";
      result.push({ref:id, action:from === to ? "Updated" : "Status changed", details:from === to ? "Record details updated" : `${from} → ${to}`});
    }
  }
  for (const id of previous.keys()) if (!next.has(id)) result.push({ref:id, action:"Removed", details:"Record removed from active data"});
  return result;
}


function update(previous:AppPayload,inputPayload:AppPayload,account:Account) {
  let payload = mergeForRole(previous, inputPayload, account);
  const droppedRequests = inputPayload.requests.filter(row => !previous.requests.some(old => old.id === row.id) && !payload.requests.some(saved => saved.id === row.id));
  if (droppedRequests.length) throw new RuleError(403, "Your account cannot save these requests. The draft remains on this device; contact Admin to recover it.");
  try { payload = protectRequestArchives(previous, payload) as AppPayload; }
  catch (error) { throw new RuleError(409, (error as Error).message); }
  // Recalculate only explicitly edited pricing with the new discount fields.
  // Workflow-only saves and legacy records keep their saved amounts unchanged.
  for (const entity of payload.quotes) {
    const quote = entity as unknown as QuoteItem;
    const old = previous.quotes.find((item) => item.id === entity.id);
    try {
      const saved = old as unknown as QuoteItem | undefined;
      if (quote.generatedInvoice && !saved?.generatedInvoice) {
        if (!saved || (!["Admin","KAM"].includes(account.role) && !(account.role === "FA" && previous.tasks.some(task=>task.type === "issue_invoice" && (task.quoteId === saved.id || task.ref === saved.id)))) || quote.status !== "Customer Accepted") throw new Error("Invoice generation requires customer acceptance of an approved quotation.");
        const generated = generateInvoice(saved,previous.requests.find(r=>r.id===saved.requestId) as never,quote.generatedInvoice.createdAt);
        if (!generated.generatedInvoice) throw new Error("Historical invoice must be retained.");
        if (quote.generatedInvoice.approvedAt) {
          if (!["Admin","FA"].includes(account.role)) throw new Error("Only FA may approve the invoice.");
          generated.generatedInvoice.approvedAt=quote.generatedInvoice.approvedAt;
          generated.generatedInvoice.approvedBy=account.name;
        }
        if (quote.generatedInvoice.sentAt) throw new Error("Save FA approval before sending the invoice.");
        Object.assign(entity,{generatedInvoice:generated.generatedInvoice,invoiceNumber:generated.invoiceNumber,invoiceAmount:generated.invoiceAmount,invoiceEnteredAmount:generated.invoiceEnteredAmount,invoiceCurrency:generated.invoiceCurrency,invoiceExchangeRate:generated.invoiceExchangeRate});
      }
      validateGeneratedInvoice(saved,entity as unknown as QuoteItem,account.role);
    } catch(error) {throw new RuleError(400, (error as Error).message);}
    const oldDocument = (old as unknown as QuoteItem | undefined)?.generatedInvoice;
    const document = quote.generatedInvoice;
    const editedDocument = oldDocument && document && JSON.stringify(oldDocument) !== JSON.stringify(document) && ["FA","Admin"].includes(account.role)
      && quote.invoiceAmount === document.quote.value && quote.invoiceEnteredAmount === document.quote.quotedValue && quote.invoiceExchangeRate === document.quote.exchangeRate && quote.invoiceCurrency === document.quote.currency;
    if (editedDocument && quote.invoiceNumber !== old?.invoiceNumber && payload.quotes.some((other) => other.id !== quote.id && String(other.invoiceNumber ?? "").toLowerCase() === quote.invoiceNumber?.toLowerCase())) throw new RuleError(400, "Invoice number already exists.");
    if (!editedDocument && quote.invoiceCurrency !== undefined && ["invoiceEnteredAmount","invoiceCurrency","invoiceAmount","invoiceExchangeRate"].some(key => JSON.stringify(old?.[key]) !== JSON.stringify(entity[key]))) {
      try {
        const savedQuote = (old ?? entity) as unknown as QuoteItem;
        const normalized = invoiceFields(savedQuote, quote.invoiceEnteredAmount, quote.invoiceCurrency, ["THB", savedQuote.currency ?? "THB"]);
        Object.assign(entity, normalized);
      } catch (error) { throw new RuleError(400, (error as Error).message); }
    }
    const pricingFields = ["lines", "orderDiscountType", "orderDiscountValue", "currency", "exchangeRate", "value", "quotedValue", "intl"];
    const pricingChanged = !old || pricingFields.some((key) => JSON.stringify(old[key]) !== JSON.stringify(entity[key]));
    if (quote.orderDiscountType === undefined || !pricingChanged) continue;
    if (!Array.isArray(quote.lines) || !quote.lines.length) throw new RuleError(400, "Quotation lines are required.");
    const error = discountError(quote.lines, quote.orderDiscountType, quote.orderDiscountValue ?? 0);
    if (error) throw new RuleError(400,error);
    const currency = quote.currency ?? "THB";
    const rate = currency === "THB" ? 1 : quote.exchangeRate;
    if (!rate || !Number.isFinite(rate) || rate <= 0) throw new RuleError(400, "A positive fixed exchange rate is required.");
    const pricing = quotationPricing(quote.lines, quote.orderDiscountType, quote.orderDiscountValue);
    entity.orderDiscountValue = quote.orderDiscountType === "none" ? 0 : quote.orderDiscountValue ?? 0;
    entity.value = pricing.total;
    entity.quotedValue = quotedCurrencyTotal(pricing.total, currency, rate);
    entity.intl = pricing.categories["International Shipping"] ?? 0;
  }
  // Freeze the sales figures at payment verification so later invoice edits do not move the dashboard.
  for (const entity of payload.quotes) {
    const q = entity as unknown as QuoteItem;
    const old = previous.quotes.find((row) => row.id === q.id) as unknown as QuoteItem | undefined;
    if (old?.verifiedSales) { entity.verifiedSales = old.verifiedSales; continue; }
    delete entity.verifiedSales;
    if (!dashboardPaymentVerified(q) || (old && JSON.stringify(old) === JSON.stringify(entity))) continue;
    const atVerification = old && dashboardPaymentVerified(old) ? old : q;
    const doc = atVerification.generatedInvoice?.quote ?? atVerification;
    entity.verifiedSales = {total: atVerification.invoiceAmount ?? doc.value, goods: quotationCategoryValue(doc, ["Goods"]), domestic: quotationCategoryValue(doc, ["Domestic Shipping"]), international: quotationCategoryValue(doc, ["International Shipping"])};
  }
  return payload;
}

export class RuleError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Operation = {
  method: "GET" | "PUT" | "POST" | "PATCH";
  previous: AppPayload;
  input: AppPayload & { request?: Entity; requestId?: string; action?: "archive"|"restore" };
  account: Account;
  at: string;
};

function projection(state: AppPayload, account: Account) {
  return {...visiblePayload(restorePendingReviewTasks(state),account),
    reservedRequestIds:state.requests.map(row=>row.id)};
}

export function applyOperation({method, previous:raw, input, account, at}: Operation) {
  const previous = businessPayload(raw);
  if (method === "GET") return {body:{data:projection(previous,account)}};
  let next: AppPayload;
  let audit;
  if (method === "POST") {
    if (!input.request) throw new RuleError(400,"Request details are required.");
    try { next = appendCustomerRequest(previous as never,input.request as never,account) as unknown as AppPayload; }
    catch (error) { throw new RuleError(400,(error as Error).message); }
  } else if (method === "PATCH") {
    const id = input.requestId;
    const action = input.action;
    if (typeof id !== "string" || (action !== "archive" && action !== "restore")) throw new RuleError(400,"Invalid archive action.");
    const row = previous.requests.find(row=>row.id===id);
    if (!row) throw new RuleError(404,"Customer Request not found.");
    if (action==="restore" ? account.role!=="Admin" : !canArchiveRequest(row,account)) throw new RuleError(403,"Permission denied.");
    try {
      const change = archiveRequest(previous,id,action,account,at);
      next = change.state as AppPayload;
      audit = [change.audit];
    } catch (error) { throw new RuleError(409,(error as Error).message); }
  } else {
    if (!input || !COLLECTIONS.every(key=>Array.isArray(input[key]) && input[key].every(row=>row && typeof row==="object" && !Array.isArray(row)))) throw new RuleError(422,"Invalid application data");
    const incoming = businessPayload(input);
    delete incoming.audit;
    delete (incoming as Record<string,unknown>).reservedRequestIds;
    next = update(previous,incoming,account);
  }
  const body = method==="POST"
    ? {data:projection(next,account),lsTask:restorePendingReviewTasks(next).tasks.find(task=>task.role==="LS" && (task.requestId??task.ref)===input.request!.id)}
    : {ok:true};
  if (method==="POST" && next===previous) return {body};
  audit ??= COLLECTIONS.flatMap(key=>changes(previous[key],next[key]).map(row=>({...row,entityType:key})));
  return {state:next,audit,body};
}
