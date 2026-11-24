import {requestStages,dashboardPaymentVerified} from "../../dashboard-quote-metrics";
import {quotationCategoryValue} from "../../quotation-pricing";
import { appendCustomerRequest } from "../../request-intake";
import { env } from "cloudflare:workers";
import { requireWorkspaceAccess, type AccessRole } from "../../access";
import { discountError, quotationPricing, quotedCurrencyTotal } from "../../quotation-pricing";
import type { QuoteItem } from "../../modules";
import { archiveRequest, protectRequestArchives, canArchiveRequest, activeRequestData } from "../../request-archive";
import { generateInvoice, validateGeneratedInvoice } from "../../generated-invoice";
import { invoiceFields } from "../../invoice-currency";
import { atomicSaveStatements } from "../../atomic-save";
import { mergeFAWarehouse } from "../../warehouse-recovery";

const COLLECTIONS = ["requests", "quotes", "tasks", "warehouse", "versions", "exchangeRates"] as const;
const EMPTY_DATA = { requests: [], quotes: [], tasks: [], warehouse: [], versions: [], exchangeRates: [], audit: [] };

type Entity = Record<string, unknown> & { id?: string | number; status?: string; fulfilmentStatus?: string; deletedAt?: unknown; sales?: unknown; requestId?: unknown; ref?: unknown };
type AppPayload = Record<(typeof COLLECTIONS)[number], Entity[]> & { audit?: unknown[] };
type Account = { email: string; name: string; role: AccessRole; status: string };

async function ensureTables() {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS app_state (
    id INTEGER PRIMARY KEY,
    payload TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`).run();
  const columns = (await env.DB.prepare("PRAGMA table_info(app_state)").all<{name:string}>()).results;
  if (!columns.some((column) => column.name === "revision")) {
    await env.DB.prepare("ALTER TABLE app_state ADD COLUMN revision INTEGER NOT NULL DEFAULT 1").run();
  }
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS app_state_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payload TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS audit_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS audit_records_ref_idx ON audit_records(ref, created_at)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS app_state_backups_created_idx ON app_state_backups(created_at)").run();
}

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
  if (account.role === "Sales") return { ...EMPTY_DATA, requests: payload.requests.filter((item) => item.sales === account.name).map(r=>({...r,currentStages:requestStages(payload.quotes.filter(q=>q.requestId===r.id) as unknown as QuoteItem[])})), tasks: ownTasks };
  if (account.role === "LS") return { ...EMPTY_DATA, requests: payload.requests.map(r=>({...r,currentStages:requestStages(payload.quotes.filter(q=>q.requestId===r.id) as unknown as QuoteItem[])})), tasks: ownTasks };
  if (account.role === "Head KAM") return { ...EMPTY_DATA, requests: payload.requests, quotes: payload.quotes, tasks: ownTasks };
  if (account.role === "FA") {
    const linked=new Set(payload.quotes.map(q=>q.requestId));
    const requests=payload.requests.filter(r=>linked.has(r.id)).map(({id,customer,customerId,phone,email,source,destination,status,createdISO})=>({id,customer,customerId,phone,email,source,destination,status,createdISO,items:[]}));
    return { ...EMPTY_DATA, requests, quotes:payload.quotes, tasks:ownTasks };
  }
  if (account.role === "OPT") return { ...EMPTY_DATA, warehouse: payload.warehouse, tasks: ownTasks };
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
  return [...previous.filter((task) => !allowed(task)), ...incoming.filter(allowed)];
}

function mergeForRole(previous: AppPayload, incoming: AppPayload, account: Account): AppPayload {
  const role = account.role;
  if (role === "Admin") return {...previous,...incoming};
  if (["Marketing", "Executive"].includes(role)) return previous;
  if (role === "KAM") return { ...previous, quotes: incoming.quotes, tasks: incoming.tasks, warehouse: incoming.warehouse };
  const result = { ...previous };
  const actionRefs = new Set<string>();
  if (role === "Sales") {
    const ownPrevious = previous.requests.filter((item) => item.sales === account.name);
    const ownIncoming = incoming.requests.filter((item) => item.sales === account.name).map(({currentStages,...request})=>request);
    differentIds(ownPrevious, ownIncoming).forEach((id) => actionRefs.add(id));
    result.requests = [...previous.requests.filter((item) => item.sales !== account.name), ...ownIncoming];
  } else if (role === "LS") {
    differentIds(previous.requests, incoming.requests).forEach((id) => actionRefs.add(id));
    result.requests = incoming.requests.map(({currentStages,...r})=>r);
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
      if(old.orderClosureReason!==item.orderClosureReason || old.orderClosureDetails!==item.orderClosureDetails) {
        if(old.status===item.status && (old.status==="Cancelled" || old.status?.startsWith("Closed -") || ["Order Cancelled","Order Closed"].includes(String(old.fulfilmentStatus)))) {
          const describe=(record:Entity)=>[record.orderClosureReason??record.customerNonPaymentReason??"Unspecified",record.orderClosureDetails].filter(Boolean).join(" · ");
          result.push({ref:id,action:"Cancellation edited",details:`${describe(old)} → ${describe(item)}`});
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

export async function GET() {
  const access = await requireWorkspaceAccess();
  if ("error" in access) return access.error;
  await ensureTables();
  const record = await env.DB.prepare("SELECT payload, revision, updated_at FROM app_state WHERE id = 1").first<{payload:string; revision:number; updated_at:string}>();
  if (!record) return Response.json({data:EMPTY_DATA, revision:0, empty:true}, {headers:{"cache-control":"private, no-store"}});
  const audit = (await env.DB.prepare("SELECT id, ref, entity_type as entityType, action, details, actor, actor_role as actorRole, created_at as createdAt FROM audit_records ORDER BY id DESC LIMIT 500").all()).results;
  const visible = restorePendingReviewTasks(visiblePayload(businessPayload(JSON.parse(record.payload)), access.account));
  return Response.json({data:{...visible, audit, reservedRequestIds:businessPayload(JSON.parse(record.payload)).requests.map(row => row.id)}, revision:record.revision, updatedAt:record.updated_at, empty:false}, {headers:{"cache-control":"private, no-store"}});
}

export async function PUT(request: Request) {
  const access = await requireWorkspaceAccess();
  if ("error" in access) return access.error;
  await ensureTables();
  const expectedRevision = Number(request.headers.get("x-app-revision"));
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) return Response.json({error:"A valid data revision is required. Refresh and try again."},{status:428});
  const incoming = await request.json();
  if (!incoming || !COLLECTIONS.every((key) => Array.isArray(incoming[key]))) return Response.json({error:"Invalid application data"},{status:400});
  const inputPayload = businessPayload(incoming);
  const existing = await env.DB.prepare("SELECT payload, revision FROM app_state WHERE id = 1").first<{payload:string; revision:number}>();
  const currentRevision = existing?.revision ?? 0;
  if (expectedRevision !== currentRevision) return Response.json({error:"Another user updated the workspace. Refresh before making more changes.", revision:currentRevision},{status:409});
  const previous = businessPayload(existing ? JSON.parse(existing.payload) : EMPTY_DATA);
  let payload = mergeForRole(previous, inputPayload, access.account);
  const droppedRequests = inputPayload.requests.filter(row => !previous.requests.some(old => old.id === row.id) && !payload.requests.some(saved => saved.id === row.id));
  if (droppedRequests.length) return Response.json({error:"Your account cannot save these requests. The draft remains on this device; contact Admin to recover it."},{status:403});
  try { payload = protectRequestArchives(previous, payload) as AppPayload; }
  catch (error) { return Response.json({error:(error as Error).message}, {status:409}); }
  // Recalculate only explicitly edited pricing with the new discount fields.
  // Workflow-only saves and legacy records keep their saved amounts unchanged.
  for (const entity of payload.quotes) {
    const quote = entity as unknown as QuoteItem;
    const old = previous.quotes.find((item) => item.id === entity.id);
    try {
      const saved = old as unknown as QuoteItem | undefined;
      if (quote.generatedInvoice && !saved?.generatedInvoice) {
        if (!saved || (!["Admin","KAM"].includes(access.account.role) && !(access.account.role === "FA" && previous.tasks.some(task=>task.type === "issue_invoice" && (task.quoteId === saved.id || task.ref === saved.id)))) || quote.status !== "Customer Accepted") throw new Error("Invoice generation requires customer acceptance of an approved quotation.");
        const generated = generateInvoice(saved,previous.requests.find(r=>r.id===saved.requestId) as never,quote.generatedInvoice.createdAt);
        if (!generated.generatedInvoice) throw new Error("Historical invoice must be retained.");
        if (quote.generatedInvoice.approvedAt) {
          if (!["Admin","FA"].includes(access.account.role)) throw new Error("Only FA may approve the invoice.");
          generated.generatedInvoice.approvedAt=quote.generatedInvoice.approvedAt;
          generated.generatedInvoice.approvedBy=access.account.name;
        }
        if (quote.generatedInvoice.sentAt) throw new Error("Save FA approval before sending the invoice.");
        Object.assign(entity,{generatedInvoice:generated.generatedInvoice,invoiceNumber:generated.invoiceNumber,invoiceAmount:generated.invoiceAmount,invoiceEnteredAmount:generated.invoiceEnteredAmount,invoiceCurrency:generated.invoiceCurrency,invoiceExchangeRate:generated.invoiceExchangeRate});
      }
      validateGeneratedInvoice(saved,entity as unknown as QuoteItem,access.account.role);
    } catch(error) {return Response.json({error:(error as Error).message},{status:400});}
    const oldDocument=(old as unknown as QuoteItem | undefined)?.generatedInvoice;
    const document=quote.generatedInvoice;
    const editedDocument = oldDocument && document && JSON.stringify(oldDocument)!==JSON.stringify(document) && ["FA","Admin"].includes(access.account.role)
      && quote.invoiceAmount===document.quote.value && quote.invoiceEnteredAmount===document.quote.quotedValue && quote.invoiceExchangeRate===document.quote.exchangeRate && quote.invoiceCurrency===document.quote.currency;
    if (editedDocument && quote.invoiceNumber!==old?.invoiceNumber && payload.quotes.some(other=>other.id!==quote.id && String(other.invoiceNumber??"").toLowerCase()===quote.invoiceNumber?.toLowerCase())) return Response.json({error:"Invoice number already exists."},{status:400});
    if (!editedDocument && quote.invoiceCurrency !== undefined && ["invoiceEnteredAmount","invoiceCurrency","invoiceAmount","invoiceExchangeRate"].some(key => JSON.stringify(old?.[key]) !== JSON.stringify(entity[key]))) {
      try {
        const savedQuote = (old ?? entity) as unknown as QuoteItem;
        const normalized = invoiceFields(savedQuote, quote.invoiceEnteredAmount, quote.invoiceCurrency, ["THB", savedQuote.currency ?? "THB"]);
        Object.assign(entity, normalized);
      } catch (error) { return Response.json({error:(error as Error).message},{status:400}); }
    }
    const pricingFields = ["lines", "orderDiscountType", "orderDiscountValue", "currency", "exchangeRate", "value", "quotedValue", "intl"];
    const pricingChanged = !old || pricingFields.some((key) => JSON.stringify(old[key]) !== JSON.stringify(entity[key]));
    if (quote.orderDiscountType === undefined || !pricingChanged) continue;
    if (!Array.isArray(quote.lines) || !quote.lines.length) return Response.json({error:"Quotation lines are required."}, {status:400});
    const error = discountError(quote.lines, quote.orderDiscountType, quote.orderDiscountValue ?? 0);
    if (error) return Response.json({error}, {status:400});
    const currency = quote.currency ?? "THB";
    const rate = currency === "THB" ? 1 : quote.exchangeRate;
    if (!rate || !Number.isFinite(rate) || rate <= 0) return Response.json({error:"A positive fixed exchange rate is required."}, {status:400});
    const pricing = quotationPricing(quote.lines, quote.orderDiscountType, quote.orderDiscountValue);
    entity.orderDiscountValue = quote.orderDiscountType === "none" ? 0 : quote.orderDiscountValue ?? 0;
    entity.value = pricing.total;
    entity.quotedValue = quotedCurrencyTotal(pricing.total, currency, rate);
    entity.intl = pricing.categories["International Shipping"] ?? 0;
  }
  for(const entity of payload.quotes) {
    const q=entity as unknown as QuoteItem;
    const old=previous.quotes.find(row=>row.id===q.id) as unknown as QuoteItem|undefined;
    if(old?.verifiedSales){entity.verifiedSales=old.verifiedSales;continue;}
    delete entity.verifiedSales;
    if(!dashboardPaymentVerified(q) || (old && JSON.stringify(old)===JSON.stringify(entity))) continue;
    const atVerification=old && dashboardPaymentVerified(old)?old:q;
    const doc=atVerification.generatedInvoice?.quote??atVerification;
    entity.verifiedSales={total:atVerification.invoiceAmount??doc.value,goods:quotationCategoryValue(doc,["Goods"]),domestic:quotationCategoryValue(doc,["Domestic Shipping"]),international:quotationCategoryValue(doc,["International Shipping"])};
  }
  const changedCollections = COLLECTIONS.filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(payload[key]));
  const updatedAt = new Date().toISOString();
  const nextRevision = currentRevision + 1;
  const auditRows = changedCollections.flatMap((key) => changes(previous[key], payload[key]).map((item) => ({...item, entityType:key})));
  const statements = atomicSaveStatements({existing:Boolean(existing), revision:currentRevision,
    previous:JSON.stringify(previous), payload:JSON.stringify(payload), at:updatedAt,
    email:access.account.email, name:access.account.name, role:access.account.role, audit:auditRows});
  const results = await env.DB.batch(statements.map(({sql,args}) => env.DB.prepare(sql).bind(...args)));
  if (!results[results.length - 1].meta.changes) return Response.json({error:"Another user updated the workspace. Refresh before making more changes."},{status:409});
  return Response.json({ok:true, revision:nextRevision, updatedAt, auditCount:auditRows.length});
}

export async function PATCH(request: Request) {
  const access = await requireWorkspaceAccess(["Admin","Sales"]);
  if ("error" in access) return access.error;
  await ensureTables();
  const expectedRevision = Number(request.headers.get("x-app-revision"));
  if (!request.headers.has("x-app-revision") || !Number.isInteger(expectedRevision) || expectedRevision < 1) return Response.json({error:"A valid saved revision is required."},{status:428});
  const input = await request.json() as {requestId?:string; action?:string};
  if (typeof input.requestId !== "string" || !["archive","restore"].includes(input.action ?? "")) return Response.json({error:"Invalid archive action."},{status:400});
  const existing = await env.DB.prepare("SELECT payload, revision FROM app_state WHERE id = 1").first<{payload:string; revision:number}>();
  if (!existing || existing.revision !== expectedRevision) return Response.json({error:"Newer data is available. Refresh before retrying."},{status:409});
  const previous = businessPayload(JSON.parse(existing.payload));
  const target = previous.requests.find(row => row.id === input.requestId);
  if (!target) return Response.json({error:"Customer Request not found."},{status:404});
  if (input.action === "restore" ? access.account.role !== "Admin" : !canArchiveRequest(target,{role:access.account.role,name:access.account.name})) return Response.json({error:"You do not have permission to archive or restore this request."},{status:403});
  const at = new Date().toISOString();
  let change;
  try { change = archiveRequest(previous,input.requestId,input.action as "archive"|"restore",access.account,at); }
  catch (error) { return Response.json({error:(error as Error).message},{status:409}); }
  const statements = atomicSaveStatements({existing:true,revision:existing.revision,previous:JSON.stringify(previous),payload:JSON.stringify(change.state),at,email:access.account.email,name:access.account.name,role:access.account.role,audit:[change.audit]});
  const results = await env.DB.batch(statements.map(({sql,args}) => env.DB.prepare(sql).bind(...args)));
  if (!results[results.length-1].meta.changes) return Response.json({error:"Another user updated the workspace. Refresh before retrying."},{status:409});
  return Response.json({ok:true,revision:existing.revision+1});
}

// Intake appends to the latest state; unrelated or role-filtered snapshots cannot erase it.
export async function POST(request: Request) {
  const access=await requireWorkspaceAccess(["Admin","Sales"]);
  if ("error" in access) return access.error;
  await ensureTables();
  const input=await request.json() as {request?:unknown};
  if(!input.request || typeof input.request!=="object")return Response.json({error:"Request details are required."},{status:400});
  for(let attempt=0;attempt<3;attempt++) {
    const record=await env.DB.prepare("SELECT payload,revision FROM app_state WHERE id=1").first<{payload:string;revision:number}>();
    const previous=businessPayload(record?JSON.parse(record.payload):EMPTY_DATA);
    let next;
    try {next=appendCustomerRequest(previous as never,input.request as never,access.account) as unknown as AppPayload;}
    catch(error){return Response.json({error:(error as Error).message},{status:400});}
    if(next===previous)return Response.json({data:{...restorePendingReviewTasks(visiblePayload(previous,access.account)),reservedRequestIds:previous.requests.map(r=>r.id)},revision:record?.revision??0,lsTask:restorePendingReviewTasks(previous).tasks.find(t=>t.role==="LS" && (t.requestId??t.ref)===(input.request as {id:string}).id)});
    const revision=record?.revision??0,at=new Date().toISOString();
    const auditRows=[...changes(previous.requests,next.requests).map(r=>({...r,entityType:"requests"})),...changes(previous.tasks,next.tasks).map(r=>({...r,entityType:"tasks"}))];
    const statements=atomicSaveStatements({existing:Boolean(record),revision,previous:JSON.stringify(previous),payload:JSON.stringify(next),at,email:access.account.email,name:access.account.name,role:access.account.role,audit:auditRows});
    const results=await env.DB.batch(statements.map(({sql,args})=>env.DB.prepare(sql).bind(...args)));
    if(results[results.length-1].meta.changes)return Response.json({data:{...restorePendingReviewTasks(visiblePayload(next,access.account)),reservedRequestIds:next.requests.map(r=>r.id)},revision:revision+1,lsTask:next.tasks.find(t=>t.role==="LS" && (t.requestId??t.ref)===(input.request as {id:string}).id)});
  }
  return Response.json({error:"The workspace is busy. Your draft has been kept; submit it again."},{status:409});
}
