"use client";

import DataExport from "./data-export";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { quotationPricing, discountError, lineTotal, quotedCurrencyTotal, reconciliationDifference, reconciliationMatches, type OrderDiscountType } from "./quotation-pricing";
import { shipmentGroups, shipmentKey } from "./shipment-queue";
import { customerPhoneError } from "./customer-phone";
import { activeRequestData, canArchiveRequest } from "./request-archive";
import { generateInvoice, invoiceTask, advanceInvoice, type GeneratedInvoice } from "./generated-invoice";
import { invoiceCurrencyChoices, invoiceFields, invoiceDefaultAmount } from "./invoice-currency";
import { paymentCurrencyChoices, paymentFields, paymentDisplayDifference } from "./payment-currency";
import { quotationPrintPageRule } from "./quotation-print";
import { canReturnSupplierFundsToKAM, recordSupplierPayment, releaseSupplierFundsToOPT, returnSupplierFundsToKAM, supplierDocumentsTask, submitSupplierDocuments } from "./supplier-procurement";
import { recoverMissingReceiveItems } from "./warehouse-recovery";
import {acceptedValue,requestStages} from "./dashboard-quote-metrics";
import { ORDER_CLOSURE_REASONS } from "./lost-reasons";

type ActiveModule = "archivedRequests" | "orders" | "requests" | "quotations" | "tasks" | "warehouse" | "documents" | "reports" | "rawData" | "users" | "prices" | "exchangeRates";
type ModalName = "editCancellation" | "invoiceEdit" | "invoicePreview" | "receiptPreview" | "request" | "requestEdit" | "quote" | "quoteEdit" | "quotePreview" | "requestDetail" | "customerConfirmation" | "taskFile" | "faDisbursement" | "procurement" | "warehouseReceive" | "trackingNumbers" | "reconciliationEdit" | "cancelOrder" | "cancelRequest" | null;
export type UserRole = "Admin" | "Marketing" | "Executive" | "Sales" | "LS" | "KAM" | "Head KAM" | "FA" | "OPT";
export const FREE_STORAGE_DAYS = 15;
type UserRecord = { email:string; name:string; role:UserRole; status:string; created_at?:string; created_by?:string };
type Confirmation = {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
};
type TaskFileDetails = {
  fileName?: string;
  fileKey?: string;
  invoiceNumber?: string;
  invoiceAmount?: number; // canonical THB, including legacy invoices
  invoiceEnteredAmount?: number;
  invoiceCurrency?: string;
  invoiceExchangeRate?: number;
  paymentAmount?: number;
  paymentEnteredAmount?: number;
  paymentCurrency?: string;
  paymentExchangeRate?: number;
  paymentDate?: string;
  paymentMethod?: string;
  paymentOutcome?: "Paid" | "Not Paid";
  nonPaymentReason?: string;
  orderClosureReason?: string;
  orderClosureDetails?: string;
};

export type SupplierDocument = { fileName: string; fileKey: string };

export type RequestProduct = {
  id: string;
  name: string;
  quantity: number;
  estimatedAmount: number;
  storeUrl: string;
  productImageName?: string;
  productImageKey?: string;
  reviewStatus?: "Pending" | "Approved" | "Rejected" | "Need More Info";
  lsNote?: string;
  reviewHistory?: Array<{ action: string; decision?: string; note: string; by: string; at: string }>;
};

export type RequestItem = {
  currentStages?:{id:string;stage:string}[];
  id: string;
  deletedAt?: string | null;
  deletedBy?: string | null;
  restoredAt?: string;
  restoredBy?: string;
  closureReason?: string;
  closureDetails?: string;
  closedAt?: string;
  closedBy?: string;
  customerId?: string;
  customer: string;
  phone: string;
  email: string;
  source: string;
  destination: string;
  purchaseSource: string;
  budget: number;
  sales: string;
  status: string;
  created: string;
  createdISO: string;
  createdAt?: string;
  note: string;
  lsNote: string;
  items: RequestProduct[];
};

export type QuoteLine = {
  id: string;
  category: string;
  name: string;
  qty: number;
  unit: string;
  unitPrice: number;
  discount: number;
  tax: string;
};

export type QuoteItem = {
  id: string;
  requestId: string;
  customer: string;
  value: number;
  intl: number;
  currency?: string;
  exchangeRate?: number;
  exchangeRateEffectiveTo?: string;
  quotedValue?: number;
  orderDiscountType?: OrderDiscountType;
  orderDiscountValue?: number;
  status: string;
  kam: string;
  updated: string;
  updatedISO: string;
  validTo: string;
  lines: QuoteLine[];
  fulfilmentStatus?: string;
  customerConfirmedAt?: string;
  customerConfirmationChannel?: string;
  customerConfirmationNote?: string;
  customerConfirmedBy?: string;
  invoiceFile?: string;
  invoiceFileKey?: string;
  invoiceNumber?: string;
  generatedInvoice?: GeneratedInvoice;
  invoiceAmount?: number; // canonical THB, including legacy invoices
  invoiceEnteredAmount?: number;
  invoiceCurrency?: string;
  invoiceExchangeRate?: number;
  paymentSlip?: string;
  paymentSlipKey?: string;
  paymentAmount?: number;
  paymentEnteredAmount?: number;
  paymentCurrency?: string;
  paymentExchangeRate?: number;
  paymentDate?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  customerPaymentOutcome?: "Paid" | "Not Paid";
  customerNonPaymentReason?: string;
  orderClosedAt?: string;
  orderClosedBy?: string;
  orderClosureReason?: string;
  orderClosureDetails?: string;
  procurementStatus?: string;
  procurementReassignedAt?: string;
  procurementReassignedBy?: string;
  supplierRequestedAmount?: number;
  supplierPaymentMethod?: string;
  supplierPaymentAmount?: number;
  supplierFundingRoute?: "Direct to Supplier" | "Transfer to KAM";
  supplierFundingAmount?: number;
  supplierFundingDate?: string;
  supplierFundingNote?: string;
  faTransferSlip?: string;
  faTransferSlipKey?: string;
  supplierPaymentSlip?: string;
  supplierPaymentSlipKey?: string;
  supplierDocuments?: SupplierDocument[];
  supplierPaymentSlips?: SupplierDocument[];
  faVerifiedBy?: string;
  verifiedSales?:{total:number;goods:number;domestic:number;international:number};
  faVerifiedAt?: string;
  reconciliationStatus?: string;
  reconciliationNote?: string;
  reconciliationUpdatedBy?: string;
  reconciliationUpdatedAt?: string;
  revisionOf?: string;
};

export type TaskItem = {
  id: number;
  role: string;
  title: string;
  ref: string;
  owner: string;
  age: string;
  priority: "Urgent" | "Normal";
  type?: "approve_invoice" | "review_request" | "create_quote" | "approve_quote" | "send_quote" | "confirm_customer" | "issue_invoice" | "send_invoice" | "record_payment" | "verify_payment" | "submit_supplier_documents" | "release_supplier_funds" | "purchase_goods" | "warehouse_receive" | "warehouse_ship";
  requestId?: string;
  quoteId?: string;
  warehouseId?: string;
};

export function withPendingLSReviewTasks<T extends { requests: RequestItem[]; tasks: TaskItem[] }>(data: T): T {
  const missing = data.requests.filter((request) =>
    !request.deletedAt && request.status === "Pending LS Review" &&
    !data.tasks.some((task) => task.role === "LS" && (task.type === "review_request" || !task.type) && (task.requestId ?? task.ref) === request.id)
  ).map((request) => {
    let hash = 2166136261;
    for (const character of request.id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    return {
      id: -(Math.abs(hash | 0) + 1), role: "LS", title: `Review ${request.items.length} items for ${request.destination || "destination not set"}`,
      ref: request.id, requestId: request.id, owner: "LS Queue", age: "just now", priority: "Normal" as const, type: "review_request" as const,
    };
  });
  return missing.length ? { ...data, tasks: [...missing, ...data.tasks] } : data;
}

const taskStageLabel = (task: TaskItem) => ({
  "":"WORKFLOW",
  review_request:"LS REVIEW",
  create_quote:"CREATE QUOTE",
  approve_quote:"APPROVAL",
  send_quote:"SEND QUOTE",
  confirm_customer:"CUSTOMER DECISION",
  issue_invoice:"INVOICE",
  approve_invoice:"INVOICE",
  send_invoice:"SEND INVOICE",
  record_payment:"CUSTOMER PAYMENT",
  verify_payment:"PAYMENT VERIFY",
  submit_supplier_documents:"SUPPLIER DOCUMENTS",
  release_supplier_funds:"SUPPLIER FUNDING",
  purchase_goods:"PROCUREMENT",
  warehouse_receive:"GOODS RECEIVING",
  warehouse_ship:"SHIPMENT",
}[task.type ?? ""] ?? "WORKFLOW");

export type WarehouseItem = {
  id: string;
  customer: string;
  item: string;
  destination: string;
  arrived: string;
  shippedAt?:string;
  arrivedISO: string;
  kam: string;
  status: string;
  quoteId?: string;
  quantity?: number;
  warehouseNote?: string;
  trackingNumbers?: string[];
  trackingReceivedNumbers?: string[];
};

export type PriceVersion = {
  id: number;
  name: string;
  uploaded: string;
  by: string;
  effective: string;
  status: string;
  rates: string;
};

export type ExchangeRateItem = {
  id: number;
  currency: string;
  thbPerUnit: number;
  effectiveFrom: string;
  effectiveTo: string;
  status: "Active" | "Inactive";
  updatedBy: string;
  updatedAt: string;
};

export type AuditEvent = {
  id: number;
  ref: string;
  entityType: string;
  action: string;
  details: string;
  actor: string;
  actorRole: string;
  createdAt: string;
};

export type AppData = {
  reservedRequestIds?: string[];
  requests: RequestItem[];
  quotes: QuoteItem[];
  tasks: TaskItem[];
  warehouse: WarehouseItem[];
  versions: PriceVersion[];
  exchangeRates: ExchangeRateItem[];
  audit: AuditEvent[];
};

export const EMPTY_DATA: AppData = { requests: [], quotes: [], tasks: [], warehouse: [], versions: [], exchangeRates: [], audit: [] };

const quoteRevisionFamily = (quote: QuoteItem) => quote.revisionOf ?? quote.id.replace(/-R\d+$/, "");
const quoteRevisionNumber = (quote: QuoteItem) => Number(quote.id.match(/-R(\d+)$/)?.[1] ?? 0);
const isLatestQuoteRevision = (quote: QuoteItem, quotes: QuoteItem[]) => {
  const family = quoteRevisionFamily(quote);
  const revision = quoteRevisionNumber(quote);
  return !quotes.some((candidate) => quoteRevisionFamily(candidate) === family && quoteRevisionNumber(candidate) > revision);
};

const sources = ["Facebook", "WhatsApp", "LINE OA", "Website", "TikTok", "Walk-in", "Referral", "Others"];
// Use the runtime's localized ISO 3166 region names as suggestions, while keeping
// destination free-form so new countries and territories are never blocked.
const destinationNames = new Intl.DisplayNames(["en"], { type: "region" });
const nonDestinationRegions = new Set(["AN", "BU", "CS", "DD", "DY", "EU", "EZ", "FX", "HV", "QO", "SU", "UK", "UN", "VD", "XA", "XB", "YD", "YU", "ZR", "ZZ"]);
const destinations = Array.from({ length: 26 * 26 }, (_, index) => {
  const code = String.fromCharCode(65 + Math.floor(index / 26), 65 + index % 26);
  return { code, name: destinationNames.of(code) ?? code };
}).filter(({ code, name }) => name !== code && !nonDestinationRegions.has(code))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));
const categories = ["Goods", "Domestic Shipping", "Buying Service Fee", "International Shipping", "Other"];
const units = ["ITEM", "SET", "BOX", "JOB", "KG"];
const taxes = ["VAT 0%", "VAT 7% Inclusive", "VAT 7% Exclusive"];
const currencies = ["THB","USD","EUR","GBP","JPY","CNY","HKD","TWD","KRW","SGD","MYR","IDR","PHP","VND","LAK","KHR","MMK","BND","INR","PKR","BDT","LKR","NPR","AED","SAR","QAR","OMR","KWD","BHD","ILS","TRY","AUD","NZD","CAD","CHF","SEK","NOK","DKK","PLN","CZK","HUF","ZAR","BRL","MXN"];
const todayISO = () => new Date().toISOString().slice(0, 10);
const displayDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const displayRequestCreated = (request: RequestItem) => request.createdAt ? new Date(request.createdAt).toLocaleString("en-GB", {timeZone:"Asia/Bangkok",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}) : displayDate(request.createdISO);
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "THB", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const currencyMoney = (value: number, currency = "THB") => {
  const code = currency.toUpperCase();
  try {
    if (!/^[A-Z]{3}$/.test(code)) throw new Error("Incomplete currency code");
    return new Intl.NumberFormat("en-US", { style: "currency", currency:code, maximumFractionDigits: code === "JPY" || code === "KRW" ? 0 : 2 }).format(Number.isFinite(value) ? value : 0);
  } catch {
    return `${code || "CUR"} ${new Intl.NumberFormat("en-US", {maximumFractionDigits:2}).format(Number.isFinite(value) ? value : 0)}`;
  }
};
const newLineId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function dateCode() {
  const date = new Date();
  const year = String(date.getFullYear()).slice(-2);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return { short: `${year}${month}${day}`, quote: `${year}-${month}${day}` };
}

function daysInStorage(arrivedISO: string,end?:string) {
  return Math.max(0, Math.floor((new Date(end??new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Bangkok"})).getTime() - new Date(arrivedISO).getTime()) / 86400000));
}

function isItemApproved(request: RequestItem, item: RequestProduct) {
  return item.reviewStatus === "Approved" || (!item.reviewStatus && request.status === "LS Confirmed");
}

function deriveRequestStatus(items: RequestProduct[]) {
  const approved = items.filter((item) => item.reviewStatus === "Approved").length;
  const pending = items.filter((item) => !item.reviewStatus || item.reviewStatus === "Pending").length;
  const needInfo = items.filter((item) => item.reviewStatus === "Need More Info").length;
  if (pending) return "Pending LS Review";
  if (needInfo) return "Need More Info";
  if (approved === items.length) return "LS Confirmed";
  if (approved > 0) return "Partially LS Approved";
  return "Rejected by LS";
}

function Status({ children }: { children: string }) {
  const key = children.toLowerCase();
  const tone = key === "inactive"
    ? "red"
    : key.includes("approved") || key.includes("confirmed") || key === "active" || key.includes("accepted") || key.includes("shipped")
      ? "green"
    : key.includes("reject") || key.includes("last free") || key.includes("charge") || key.includes("revision")
      ? "red"
      : key.includes("pending") || key.includes("warning") || key.includes("more info")
        ? "amber"
        : "blue";
  return <span className={`status status-${tone}`}>{children}</span>;
}

function ModuleHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="section-toolbar module-toolbar"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div>{action}</div>;
}

function Modal({ title, subtitle, children, onClose, wide }: { title: string; subtitle: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`modal${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
      <header className="modal-head"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="modal-close" onClick={onClose} aria-label="Close">×</button></header>
      <div className="modal-body">{children}</div>
    </section>
  </div>;
}

function EmptyState({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return <div className="empty-state"><span>0</span><h3>{title}</h3><p>{detail}</p>{action}</div>;
}

function RequestModal({ requests, reservedRequestIds = [], initialRequest, currentUserName, onClose, onSubmit }: { requests: RequestItem[]; reservedRequestIds?: string[]; initialRequest?: RequestItem; currentUserName: string; onClose: () => void; onSubmit: (request: RequestItem) => void }) {
  const nameParts = initialRequest?.customer.trim().split(/\s+/) ?? [];
  const initialSourceIsMaster = !initialRequest?.source || sources.includes(initialRequest.source);
  const [sourceChoice, setSourceChoice] = useState(initialSourceIsMaster ? (initialRequest?.source ?? "LINE OA") : "Others");
  const [otherSource, setOtherSource] = useState(initialSourceIsMaster ? "" : (initialRequest?.source ?? ""));
  const [items, setItems] = useState<RequestProduct[]>(initialRequest?.items.map((item) => ({...item})) ?? [{ id: newLineId(), name: "", quantity: 1, estimatedAmount: 0, storeUrl: "", reviewStatus:"Pending", lsNote:"" }]);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const [imageErrors, setImageErrors] = useState<Record<string,string>>({});
  const updateItem = (id: string, patch: Partial<RequestProduct>) => setItems((current) => current.map((item) => item.id === id ? {...item, ...patch} : item));
  const uploadProductImage = async (itemId: string, file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setImageErrors((current) => ({...current, [itemId]:"Please select an image file."})); return; }
    if (file.size > 5 * 1024 * 1024) { setImageErrors((current) => ({...current, [itemId]:"Maximum image size is 5 MB."})); return; }
    setUploadingImageId(itemId);
    setImageErrors((current) => ({...current, [itemId]:""}));
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("quoteId", itemId);
      body.append("kind", "product-image");
      const response = await fetch("/api/files", {method:"POST", body});
      const responseText = await response.text();
      let result: {key?:string; fileName?:string; error?:string} = {};
      try { result = JSON.parse(responseText) as typeof result; } catch { result.error = responseText || `Upload failed (${response.status})`; }
      if (!response.ok || !result.key) throw new Error(result.error ?? "Image upload failed");
      updateItem(itemId, {productImageName:result.fileName ?? file.name, productImageKey:result.key});
    } catch (reason) {
      setImageErrors((current) => ({...current, [itemId]:reason instanceof Error ? reason.message : "Image upload failed"}));
    } finally { setUploadingImageId(null); }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const phoneInput = event.currentTarget.elements.namedItem("phone") as HTMLInputElement;
    phoneInput.setCustomValidity(customerPhoneError(phoneInput.value));
    if (!event.currentTarget.reportValidity()) return;
    const iso = initialRequest?.createdISO ?? todayISO();
    const code = dateCode().short;
    const sequence = String(Math.max(0, ...[...requests.map(item => item.id), ...reservedRequestIds].filter(id => id.startsWith(`REQ-${code}-`)).map(id => Number(id.split("-").at(-1)) || 0)) + 1).padStart(3, "0");
    const destination = String(data.get("destination") || "Taiwan");
    const destinationChanged = Boolean(initialRequest && initialRequest.destination !== destination);
    const normalizedItems = items.map((item) => {
      const previous = initialRequest?.items.find((row) => row.id === item.id);
      const productChanged = !previous || previous.name !== item.name || previous.quantity !== item.quantity || previous.estimatedAmount !== item.estimatedAmount || previous.storeUrl !== item.storeUrl || previous.productImageKey !== item.productImageKey;
      if (initialRequest && !destinationChanged && !productChanged) return {...item, reviewStatus:previous?.reviewStatus ?? "Pending" as const, lsNote:previous?.lsNote ?? ""};
      return {...item, reviewStatus:"Pending" as const, lsNote:""};
    });
    onSubmit({
      id: initialRequest?.id ?? `REQ-${code}-${sequence}`,
      customerId: String(data.get("customerId") || "").trim(),
      customer: `${data.get("firstName")} ${data.get("lastName")}`.trim(),
      phone: String(data.get("phone") || "–"),
      email: String(data.get("email") || "–"),
      source: sourceChoice === "Others" ? otherSource.trim() : sourceChoice,
      destination,
      purchaseSource: String(data.get("purchaseSource") || "Store not specified"),
      budget: items.reduce((sum, item) => sum + item.estimatedAmount, 0),
      sales: initialRequest?.sales ?? currentUserName,
      status: initialRequest ? deriveRequestStatus(normalizedItems) : "Pending LS Review",
      created: initialRequest?.created ?? `${displayDate(iso)} · just now`,
      createdISO: iso,
      createdAt: initialRequest?.createdAt ?? (initialRequest ? undefined : new Date().toISOString()),
      note: String(data.get("note") || ""),
      lsNote: initialRequest?.lsNote ?? "",
      items: normalizedItems,
    });
  };
  return <Modal title={initialRequest ? `Edit ${initialRequest.id}` : "Create Customer Request"} subtitle={initialRequest ? "Unchanged items keep their LS result. Edited or new items return to Pending review." : "Sales captures the customer requirement for LS review."} onClose={onClose} wide>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="field"><span>Customer ID *</span><input name="customerId" defaultValue={initialRequest?.customerId ?? ""} placeholder="CUST-000001" required/></label>
        <label className="field"><span>First name *</span><input name="firstName" defaultValue={nameParts[0] ?? ""} required/></label>
        <label className="field"><span>Last name *</span><input name="lastName" defaultValue={nameParts.slice(1).join(" ")} required/></label>
        <label className="field"><span>Mobile number *</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={25} placeholder="+1 212 555 0123 or 0812345678" title="7–15 digits; optional leading +, spaces, hyphens or parentheses" defaultValue={initialRequest?.phone ?? ""} onInput={(event) => { event.currentTarget.setCustomValidity(customerPhoneError(event.currentTarget.value)); }} required/><small>7–15 digits. Country code and common separators are allowed.</small></label>
        <label className="field"><span>Email</span><input name="email" type="email" defaultValue={initialRequest?.email === "–" ? "" : initialRequest?.email}/></label>
        <label className="field"><span>Acquisition channel *</span><select name="source" value={sourceChoice} onChange={(event) => setSourceChoice(event.target.value)}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label>
        {sourceChoice === "Others" ? <label className="field"><span>Other acquisition channel *</span><input value={otherSource} onChange={(event) => setOtherSource(event.target.value)} placeholder="Enter channel" required/></label> : null}
        <label className="field"><span>Destination country / territory *</span><input name="destination" list="destination-country-options" autoComplete="country-name" maxLength={100} defaultValue={initialRequest?.destination ?? "Taiwan"} placeholder="Search or enter a country" required/><datalist id="destination-country-options">{destinations.map(({ code, name }) => <option key={code} value={name}/>)}</datalist><small>Start typing to search, or enter a country name.</small></label>
        <label className="field field-wide"><span>Purchase source</span><select name="purchaseSource" defaultValue={initialRequest?.purchaseSource}><option>Store specified by customer</option><option>Store not specified</option></select></label>
      </div>
      <div className="line-editor-head"><div><strong>Requested items</strong><p>Add each product as a separate line.</p></div><button className="outline-button" type="button" onClick={() => setItems((current) => [...current, { id:newLineId(), name:"", quantity:1, estimatedAmount:0, storeUrl:"", reviewStatus:"Pending", lsNote:"" }])}>＋ Add item</button></div>
      <div className="line-editor">{items.map((item, index) => { const decisionLocked = Boolean(initialRequest && ["Approved","Rejected"].includes(initialRequest.items.find((row) => row.id === item.id)?.reviewStatus ?? "")); return <div className={`request-line${decisionLocked ? " review-locked" : ""}`} key={item.id}><span className="line-number">{index + 1}</span><label className="field"><span>Product name *</span><input value={item.name} disabled={decisionLocked} onChange={(event) => updateItem(item.id, {name:event.target.value})} required/></label><label className="field"><span>Quantity *</span><input type="number" min="1" value={item.quantity} disabled={decisionLocked} onChange={(event) => updateItem(item.id, {quantity:Number(event.target.value)})} required/></label><label className="field"><span>Budget</span><input type="number" min="0" value={item.estimatedAmount} disabled={decisionLocked} onChange={(event) => updateItem(item.id, {estimatedAmount:Number(event.target.value)})}/></label><label className="field"><span>Store URL</span><input type="url" value={item.storeUrl} disabled={decisionLocked} onChange={(event) => updateItem(item.id, {storeUrl:event.target.value})}/></label><label className="field product-image-field"><span>Product image (optional)</span><span className="product-image-picker">{item.productImageKey ? <img src={`/api/files?key=${encodeURIComponent(item.productImageKey)}`} alt={item.productImageName ?? item.name}/> : <i>IMG</i>}<b>{uploadingImageId === item.id ? "Uploading…" : item.productImageName ?? "Choose image"}</b><input type="file" accept="image/*" disabled={decisionLocked || uploadingImageId === item.id} onChange={(event) => void uploadProductImage(item.id, event.target.files?.[0])}/></span>{decisionLocked ? <small>LS decision locked. Request re-review before changing this item.</small> : imageErrors[item.id] ? <small className="image-upload-error">{imageErrors[item.id]}</small> : <small>JPG, PNG or WEBP · max 5 MB</small>}</label><button className="remove-line" type="button" aria-label={`Remove item ${index + 1}`} disabled={items.length === 1 || decisionLocked} onClick={() => setItems((current) => current.filter((row) => row.id !== item.id))}>×</button></div>; })}</div>
      <div className="line-total"><span>Estimated budget</span><strong>{money(items.reduce((sum, item) => sum + item.estimatedAmount, 0))}</strong></div>
      <label className="field field-wide"><span>Additional notes</span><textarea name="note" rows={3} defaultValue={initialRequest?.note}/></label>
      <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={Boolean(uploadingImageId)}>{uploadingImageId ? "Uploading image…" : initialRequest ? "Save Request Changes" : "Save and send to LS"}</button></div>
    </form>
  </Modal>;
}

function QuoteModal({ requests, quotes, exchangeRates, initialQuote, initialRequestId, outputId, revisionOf, currentUserName, onClose, onSubmit }: { requests: RequestItem[]; quotes: QuoteItem[]; exchangeRates: ExchangeRateItem[]; initialQuote?: QuoteItem; initialRequestId?: string; outputId?: string; revisionOf?: string; currentUserName: string; onClose: () => void; onSubmit: (quote: QuoteItem) => void }) {
  const firstRequestId = initialQuote?.requestId ?? initialRequestId ?? requests[0]?.id ?? "";
  const [requestId, setRequestId] = useState(firstRequestId);
  const [currency, setCurrency] = useState(initialQuote?.currency ?? "THB");
  const [exchangeRate, setExchangeRate] = useState(initialQuote?.exchangeRate ?? 1);
  const activeRates = exchangeRates.filter((rate) => rate.status === "Active" && rate.effectiveFrom <= todayISO() && rate.effectiveTo >= todayISO());
  const currencyChoices = invoiceCurrencyChoices(exchangeRates,initialQuote,todayISO());
  const selectedRate = activeRates.find((rate) => rate.currency === currency);
  const approvedLines = (request?: RequestItem): QuoteLine[] => (request?.items ?? []).filter((item) => request ? isItemApproved(request, item) : false).map((item) => ({id:newLineId(), category:"Goods", name:item.name, qty:item.quantity, unit:"ITEM", unitPrice:item.quantity ? item.estimatedAmount / item.quantity : 0, discount:0, tax:"VAT 0%"}));
  const [lines, setLines] = useState<QuoteLine[]>(() => initialQuote ? initialQuote.lines.map((line) => ({...line, id:newLineId()})) : approvedLines(requests.find((item) => item.id === firstRequestId)));
  const [orderDiscountType, setOrderDiscountType] = useState<OrderDiscountType>(initialQuote?.orderDiscountType ?? "none");
  const [orderDiscountValue, setOrderDiscountValue] = useState(initialQuote?.orderDiscountValue ?? 0);
  const pricing = quotationPricing(lines, orderDiscountType, orderDiscountValue);
  const [error, setError] = useState("");
  useEffect(() => {
    if (initialQuote) return;
    const selected = requests.find((item) => item.id === requestId);
    setLines(approvedLines(selected));
    setError("");
  }, [requestId]);
  
  const save = (status: "Draft" | "Pending Head KAM") => {
    const selected = requests.find((item) => item.id === requestId);
    if (!selected) { setError("Create and LS-confirm a customer request first."); return; }
    if (!lines.length) { setError("Keep at least one LS-approved item in the quotation."); return; }
    if (currency !== "THB" && (!exchangeRate || exchangeRate <= 0)) { setError("Enter the exchange rate to THB for this quotation."); return; }
    const validationError = discountError(lines, orderDiscountType, orderDiscountValue);
    if (validationError) { setError(validationError); return; }
    const iso = todayISO();
    const code = dateCode().quote;
    const sequence = String(quotes.filter((item) => item.id.includes(code)).length + 1).padStart(3, "0");
    const valid = new Date(`${iso}T00:00:00`); valid.setDate(valid.getDate() + 15);
    const thbTotal = pricing.total;
    const thbRate = currency === "THB" ? 1 : exchangeRate;
    onSubmit({
      ...((outputId ?? initialQuote?.id) === initialQuote?.id ? initialQuote : undefined),
      id: outputId ?? initialQuote?.id ?? `RNP-BY-${code}-${sequence}`,
      requestId: selected.id,
      customer: selected.customer,
      value: thbTotal,
      intl: pricing.categories["International Shipping"] ?? 0,
      orderDiscountType,
      orderDiscountValue: orderDiscountType === "none" ? 0 : orderDiscountValue,
      currency,
      exchangeRate:thbRate,
      exchangeRateEffectiveTo:currency === "THB" ? undefined : selectedRate?.effectiveTo ?? initialQuote?.exchangeRateEffectiveTo,
      quotedValue:quotedCurrencyTotal(thbTotal, currency, thbRate),
      status,
      kam: currentUserName,
      updated: `${displayDate(iso)} · just now`,
      updatedISO: iso,
      validTo: displayDate(valid.toISOString().slice(0,10)),
      lines: lines.map((item) => ({...item, name:item.name.trim() || item.category})),
      revisionOf: revisionOf ?? initialQuote?.revisionOf,
    });
  };
  return <Modal title={revisionOf ? "Create Quotation Revision" : initialQuote ? `Edit ${initialQuote.id}` : "Create Quotation"} subtitle={`${outputId ?? initialQuote?.id ?? "RNP-BY-YY-MMDD-###"} · Valid for 15 days`} onClose={onClose} wide>
    {!requests.length ? <EmptyState title="No eligible customer request" detail="LS must confirm a customer request before a quotation can be submitted."/> : <>
      <label className="field"><span>Customer Request *</span><select value={requestId} disabled={Boolean(initialQuote)} onChange={(event) => setRequestId(event.target.value)}>{requests.map((request) => <option value={request.id} key={request.id}>{request.id} · {request.customer} · {request.destination}</option>)}</select></label>
      <div className="approval-note"><strong>Auto-filled:</strong> Only LS-approved Request items are added below. KAM can remove any item before submitting.</div>
      <div className="line-editor-head"><div><strong>Quotation lines</strong><p>Approved goods are prefilled. Add service fees as separate lines.</p></div><button className="outline-button" type="button" onClick={() => setLines((current) => [...current, { id:newLineId(), category:"International Shipping", name:"", qty:1, unit:"JOB", unitPrice:0, discount:0, tax:"VAT 0%" }])}>＋ Add service line</button></div>
      {!lines.length ? <div className="inline-empty">No approved item remains. Select another Request or ask LS to approve at least one item.</div> : null}
      <PriceLines lines={lines} setLines={setLines}/>
      <div className="form-grid"><label className="field"><span>Discount</span><select value={orderDiscountType} onChange={(event) => { setOrderDiscountType(event.target.value as OrderDiscountType); setOrderDiscountValue(0); setError(""); }}><option value="none">No discount</option><option value="fixed">Fixed amount (THB)</option><option value="percentage">Percentage (%)</option></select></label>{orderDiscountType !== "none" ? <label className="field"><span>{orderDiscountType === "fixed" ? "Discount amount (THB)" : "Discount percentage (%)"}</span><input type="number" min="0" max={orderDiscountType === "fixed" ? pricing.eligibleSubtotal : 100} step="0.01" value={orderDiscountValue} onChange={(event) => setOrderDiscountValue(Number(event.target.value))}/></label> : null}</div>
      <div className="line-total"><span>Final quotation total (THB)</span><strong>{currencyMoney(pricing.total, "THB")}</strong></div>
      <section className="currency-step"><div className="line-editor-head"><div><strong>Quotation Currency</strong><p>Complete all THB pricing above, then select the currency shown to the customer.</p></div></div><label className="field"><span>Currency *</span><select value={currency} onChange={(event) => { const next=event.target.value; setCurrency(next); setExchangeRate(next === "THB" ? 1 : activeRates.find((rate) => rate.currency === next)?.thbPerUnit ?? 0); }}>{currencyChoices.map((item) => <option key={item}>{item}</option>)}</select><small>{currencyChoices.length === 1 ? "Admin must add an active currency in Exchange Rate Master." : "Rates are controlled by Admin."}</small></label>{currency !== "THB" ? <section className="exchange-panel"><div className="exchange-panel-head"><div><strong>RNP Fixed Exchange Rate</strong><p>THB prices are converted automatically. KAM cannot override this rate.</p></div><span>{currency}</span></div><div className="exchange-fields"><label className="field"><span>Foreign → THB</span><div className="rate-input"><b>1 {currency}</b><span>=</span><strong>{exchangeRate || "–"}</strong><b>THB</b></div></label><label className="field"><span>THB → Foreign</span><div className="rate-input"><b>1 THB</b><span>=</span><strong>{exchangeRate > 0 ? Number((1 / exchangeRate).toFixed(8)) : "–"}</strong><b>{currency}</b></div></label></div><div className="converted-total"><span>Customer quotation total</span><strong>{currencyMoney(exchangeRate > 0 ? pricing.total / exchangeRate : 0, currency)}</strong></div><p className="rate-validity">Rate valid through {selectedRate?.effectiveTo ? displayDate(selectedRate.effectiveTo) : initialQuote?.exchangeRateEffectiveTo ? displayDate(initialQuote.exchangeRateEffectiveTo) : "–"}</p></section> : null}</section>
      <div className="approval-note"><strong>Approval:</strong> Submitted quotations are assigned to the Head of KAM before they can be sent to the customer.</div>
      {error ? <p className="form-error">{error}</p> : null}
      <div className="modal-actions"><button type="button" className="outline-button" onClick={() => save("Draft")}>Save Draft</button><button className="primary-button" type="button" onClick={() => save("Pending Head KAM")}>Submit to Head KAM</button></div>
    </>}
  </Modal>;
}

function PriceLines({lines,setLines}:{lines:QuoteLine[];setLines:React.Dispatch<React.SetStateAction<QuoteLine[]>>}) {
  const updateLine = (id: string, patch: Partial<QuoteLine>) => setLines((current) => current.map((item) => item.id === id ? {...item, ...patch} : item));
  return <div className="line-editor quote-editor">{lines.map((line, index) => <div className="quote-form-line" key={line.id}><span className="line-number">{index + 1}</span><label className="field"><span>Category</span><select value={line.category} onChange={(event) => updateLine(line.id, {category:event.target.value})}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field line-description"><span>Description (optional)</span><input value={line.name} placeholder="Uses category if left blank" onChange={(event) => updateLine(line.id, {name:event.target.value})}/></label><label className="field"><span>Qty</span><input type="number" min="0.01" step="0.01" value={line.qty} onChange={(event) => updateLine(line.id, {qty:Number(event.target.value)})}/></label><label className="field"><span>Unit</span><select value={line.unit} onChange={(event) => updateLine(line.id, {unit:event.target.value})}>{units.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Unit price (THB)</span><input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => updateLine(line.id, {unitPrice:Number(event.target.value)})}/></label><label className="field"><span>Discount (THB)</span><input type="number" min="0" step="0.01" value={line.discount} onChange={(event) => updateLine(line.id, {discount:Number(event.target.value)})}/></label><label className="field"><span>VAT</span><select value={line.tax} onChange={(event) => updateLine(line.id, {tax:event.target.value})}>{taxes.map((item) => <option key={item}>{item}</option>)}</select></label><div className="line-amount"><span>Line total</span><strong>{money(lineTotal(line))}</strong></div><button className="remove-line" type="button" aria-label={`Remove line ${index + 1}`} onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}>×</button></div>)}</div>;
}

function FullInvoiceEditor({invoice,request,onSave,onClose}:{invoice:GeneratedInvoice;request?:RequestItem;onSave:(invoice:GeneratedInvoice)=>void;onClose:()=>void}) {
  const q=invoice.quote, customer=invoice.customer ?? request;
  const [lines,setLines]=useState(q.lines);
  const [kind,setKind]=useState<OrderDiscountType>(q.orderDiscountType??"none");
  const [discount,setDiscount]=useState(q.orderDiscountValue??0);
  const [error,setError]=useState("");
  const pricing=quotationPricing(lines,kind,discount);
  const field=(label:string,name:string,value:string|undefined,required=false,type="text")=><label className="field"><span>{label}</span><input name={name} defaultValue={value??""} required={required} type={type}/></label>;
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget), get=(key:string)=>String(data.get(key)??"").trim();
    const currency=get("currency").toUpperCase(), rate=currency==="THB"?1:Number(get("rate"));
    const problem=discountError(lines,kind,discount);
    if(!lines.length || problem || !/^[A-Z]{3}$/.test(currency) || !Number.isFinite(rate) || rate<=0){setError(problem??"Check invoice lines, currency and exchange rate.");return;}
    onSave({...invoice,number:get("number"),createdAt:get("date")+invoice.createdAt.slice(10),seller:{...invoice.seller,name:get("seller"),address:get("sellerAddress")},
      billing:{customerId:get("customerId"),phone:get("phone"),email:get("email"),source:get("source"),destination:get("destination"),address:get("address"),taxId:get("taxId")},
      paymentTerms:get("terms").split(/\r?\n/).map(t=>t.trim()).filter(Boolean),
      quote:{...q,customer:get("customer"),kam:get("issuer"),updatedISO:get("date"),validTo:get("valid"),lines:lines.map(l=>({...l,name:l.name.trim()||l.category})),currency,exchangeRate:rate,orderDiscountType:kind,orderDiscountValue:discount,intl:pricing.categories["International Shipping"]??0,value:pricing.total,quotedValue:quotedCurrencyTotal(pricing.total,currency,rate)}});
  };
  const bill=invoice.billing;
  return <Modal title="Edit Invoice" subtitle={invoice.number} wide onClose={onClose}><form onSubmit={submit}>
    <h3>Document</h3><div className="form-grid">{field("Invoice number","number",invoice.number,true)}{field("Issue date","date",invoice.createdAt.slice(0,10),true,"date")}{field("Valid until","valid",q.validTo)}{field("Issued by","issuer",q.kam,true)}{field("Seller name","seller",invoice.seller.name,true)}{field("Seller address","sellerAddress",invoice.seller.address)}</div>
    <h3>Customer</h3><div className="form-grid">{field("Billing name","customer",q.customer,true)}{field("Customer ID","customerId",bill?.customerId??customer?.customerId)}{field("Phone","phone",bill?.phone??customer?.phone)}{field("Email","email",bill?.email??customer?.email)}{field("Channel","source",bill?.source??customer?.source)}{field("Destination country","destination",bill?.destination??customer?.destination)}{field("Billing address","address",bill?.address)}{field("Tax ID","taxId",bill?.taxId)}</div>
    <div className="line-editor-head"><h3>Invoice lines</h3><button type="button" className="outline-button" onClick={()=>setLines([...lines,{id:newLineId(),name:"",category:"Goods",qty:1,unit:"ITEM",unitPrice:0,discount:0,tax:"VAT 0%"}])}>Add line</button></div>
    <PriceLines lines={lines} setLines={setLines}/>
    <div className="form-grid"><label className="field"><span>Order discount</span><select value={kind} onChange={e=>{setKind(e.target.value as OrderDiscountType);setDiscount(0);}}><option value="none">None</option><option value="fixed">Fixed THB</option><option value="percentage">Percentage</option></select></label>{kind!=="none" && <label className="field"><span>Discount value</span><input type="number" step="0.01" min="0" value={discount} onChange={e=>setDiscount(Number(e.target.value))}/></label>}{field("Invoice currency","currency",q.currency??"THB",true)}<label className="field"><span>THB per currency unit</span><input name="rate" type="number" step="any" defaultValue={q.exchangeRate??1}/></label></div>
    <div className="line-total"><span>Total (THB)</span><strong>{money(pricing.total)}</strong></div>
    <label className="field"><span>Payment terms (one per line)</span><textarea name="terms" rows={4} defaultValue={invoice.paymentTerms.join("\n")}/></label>
    {error && <p role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button">Save Invoice</button></div>
  </form></Modal>;
}

function QuotePreview({ quote, quotes, onOpenQuote, request, role, onClose, onAction, onEdit, invoice, invoiceAction, receipt=false }: { invoice?:GeneratedInvoice; invoiceAction?:{label:string;run:()=>void}; receipt?:boolean; quote: QuoteItem; quotes?: QuoteItem[]; onOpenQuote?: (quote: QuoteItem) => void; request?: RequestItem; role: UserRole; onClose: () => void; onAction: (id: string, action: string) => void; onEdit: (quote: QuoteItem) => void }) {
  const billing=(invoice ?? (receipt ? quote.generatedInvoice : undefined))?.billing;
  const documentTitle = receipt ? "RECEIPT" : invoice ? "INVOICE" : "QUOTATION";
  const documentNumber = receipt ? `RNP-RC-${quote.id}` : invoice?.number ?? quote.id;
  const quoteCurrency = quote.currency ?? "THB";
  const quoteRate = quoteCurrency === "THB" ? 1 : (quote.exchangeRate || 1);
  const inQuoteCurrency = (value:number) => quoteCurrency === "THB" ? value : value / quoteRate;
  const { subtotal, discount, vat } = quotationPricing(quote.lines, quote.orderDiscountType, quote.orderDiscountValue);
  const canKAM = ["Admin","KAM"].includes(role);
  const canHeadKAM = ["Admin","Head KAM"].includes(role);
  const quoteExpiry = new Date(`${quote.updatedISO}T23:59:59`); quoteExpiry.setDate(quoteExpiry.getDate() + 15);
  const canReopen = canKAM && quote.status.startsWith("Closed -") && Date.now() <= quoteExpiry.getTime();
  // Only the newest revision of a quotation may move forward. An older revision is read-only,
  // so it can never be sent or recorded as customer-confirmed by mistake.
  const latestRevision = (quotes ?? []).filter((item) => quoteRevisionFamily(item) === quoteRevisionFamily(quote)).reduce<QuoteItem | null>((best, item) => !best || quoteRevisionNumber(item) > quoteRevisionNumber(best) ? item : best, null);
  const supersededBy = !receipt && !invoice && latestRevision && latestRevision.id !== quote.id ? latestRevision : null;
  const action = supersededBy ? null : quote.status === "Draft" && canKAM ? ["Submit for Approval", "submit"] : quote.status === "Pending Head KAM" && canHeadKAM ? ["Head KAM: Approve Quotation", "approve"] : quote.status === "Approved" && canKAM ? ["KAM: Mark as Sent to Customer", "send"] : quote.status === "Sent to Customer" && canKAM ? ["KAM: Record Customer Confirmed", "accept"] : canReopen ? ["KAM: Reopen Order", "reopen"] : null;
  const canDownload = receipt || !["Draft", "Pending Head KAM"].includes(quote.status);
  const editLabel = supersededBy ? null : canKAM ? quote.status === "Draft" ? "Edit Quotation" : quote.status === "Pending Head KAM" ? "Withdraw & Edit" : ["Approved", "Sent to Customer"].includes(quote.status) ? "Create Revision" : null : null;
  const printQuote = () => {
    const originalTitle = document.title;
    const restoreTitle = () => { document.title = originalTitle; window.removeEventListener("afterprint", restoreTitle); };
    document.title = documentNumber;
    window.addEventListener("afterprint", restoreTitle);
    window.print();
    window.setTimeout(restoreTitle, 1200);
  };
  return <div className="modal-backdrop quote-backdrop"><section className="modal quote-preview-modal" role="dialog" aria-modal="true" aria-label={`Quotation ${quote.id}`}>
    <header className="modal-head no-print"><div><h3>{receipt ? "Receipt Preview" : invoice ? "Invoice Preview" : "Quotation Preview"}</h3><p>{quote.id} · {quote.status}{supersededBy ? " · Old revision" : ""}</p></div><button className="modal-close" onClick={onClose} aria-label="Close">×</button></header>
    {supersededBy ? <div className="superseded-banner no-print" role="status"><div><strong>Old revision · read only</strong><span>{quote.id} was replaced by {supersededBy.id}. Only the newest revision can be sent, confirmed or revised.</span></div>{onOpenQuote ? <button className="primary-button" type="button" onClick={() => onOpenQuote(supersededBy)}>Open {supersededBy.id}</button> : null}</div> : null}
    <div className="quote-preview-scroll"><div className="quote-sheet" id="quote-print-area">
      <style>{quotationPrintPageRule(documentNumber, documentTitle)}</style>
      <header className="quote-header"><div className="quote-brand"><div className="quote-logo-frame"><img className="quote-official-logo" src="/rnp-express-official-logo.png" alt="RNP Express" width={768} height={768}/></div><div className="quote-company-copy"><strong>RNP EXPRESS</strong><span>INTERNATIONAL SHIPPING</span><small>Connecting the World Through Happiness</small></div></div><div className="quote-document-title"><p>OFFICIAL DOCUMENT</p><h2>{documentTitle}</h2><span>{documentNumber}</span></div></header>
      <section className="quote-meta"><div><strong>Seller</strong><p>{invoice?.seller.name ?? "RNP Express Co., Ltd."}</p>{invoice ? <p>{invoice.seller.address}</p> : <p>200 Pattanachonabot 3 Road, Khlong Song Ton Nun,<br/>Lat Krabang, Bangkok 10520</p>}{!invoice ? <p>Tax ID: 0105563094218</p> : null}</div><div><strong>Customer</strong><p>{receipt ? quote.generatedInvoice?.quote.customer ?? quote.customer : quote.customer}</p><p>Customer ID: {(billing?.customerId ?? request?.customerId) || "–"}</p><p>Phone: {billing?.phone ?? request?.phone ?? "–"}</p><p>Email: {billing?.email ?? request?.email ?? "–"}</p><p>Channel: {billing?.source ?? request?.source ?? "–"}</p><p>Destination country: {billing?.destination || request?.destination || quote.generatedInvoice?.customer?.destination || "–"}</p>{billing?.address && <p>Address: {billing.address}</p>}{billing?.taxId && <p>Tax ID: {billing.taxId}</p>}</div><div className="quote-date"><p><span>{receipt ? "Receipt date" : "Issue date"}</span>{receipt ? (quote.paymentDate ? displayDate(quote.paymentDate) : "–") : displayDate(invoice?.createdAt.slice(0,10) ?? quote.updatedISO)}</p>{receipt ? <><p><span>Payment method</span>{quote.paymentMethod ?? "–"}</p><p><span>Reference</span>{quote.id}</p></> : <><p><span>Valid until</span>{quote.validTo}</p><p><span>Currency</span>{quoteCurrency}</p>{quoteCurrency !== "THB" ? <p><span>Rate to THB</span>{quote.exchangeRate}</p> : null}</>}</div></section>
      {receipt ? <div className="quote-table-scroll"><table className="quote-lines"><thead><tr><th>Description</th><th>Reference</th><th>Payment method</th><th>Amount received ({quote.paymentCurrency ?? "THB"})</th><th>THB equivalent</th></tr></thead><tbody><tr><td><strong>Customer payment received</strong><small>For quotation {quote.id}{quote.invoiceNumber ? ` · Invoice ${quote.invoiceNumber}` : ""}</small></td><td>{quote.id}</td><td>{quote.paymentMethod ?? "–"}</td><td>{currencyMoney(quote.paymentEnteredAmount ?? quote.paymentAmount ?? 0,quote.paymentCurrency ?? "THB")}</td><td>{money(quote.paymentAmount ?? 0)}</td></tr></tbody></table></div> : <div className="quote-table-scroll"><table className="quote-lines"><thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Unit price</th><th>Discount</th><th>VAT</th><th>Total</th></tr></thead><tbody>{quote.lines.map((line, index) => <tr key={line.id}><td><span>{index + 1}</span><strong>{line.name}</strong><small>{line.category}</small></td><td>{line.qty.toFixed(2)}</td><td>{line.unit}</td><td>{inQuoteCurrency(line.unitPrice).toLocaleString("en-US", {minimumFractionDigits:2})}</td><td>{inQuoteCurrency(line.discount).toLocaleString("en-US", {minimumFractionDigits:2})}</td><td>{line.tax}</td><td>{inQuoteCurrency(lineTotal(line)).toLocaleString("en-US", {minimumFractionDigits:2})}</td></tr>)}</tbody></table></div>}
      <div className="quote-closing"><section className="quote-summary"><div><strong>{receipt ? "Receipt note" : "Terms"}</strong>{receipt ? <p>RNP Express acknowledges receipt of the payment recorded above for this order.</p> : !invoice ? <p>This quotation and its fixed exchange rate are valid for 15 days from the issue date.</p> : <p>Quotation reference: {quote.id}</p>}{!receipt && (invoice ? invoice.paymentTerms.map(term=><p key={term}>{term}</p>) : <><p>Payment must be made to the company bank account stated in the final document.</p><p>Goods cost is based on the store total provided for procurement.</p>{quoteCurrency !== "THB" ? <p>For payments made in a foreign currency, all bank charges, intermediary bank fees and currency-conversion fees shall be borne by the customer. RNP Express must receive the full quoted amount.</p> : null}</>)}</div><div>{receipt ? <p className="grand-total"><span>Amount received (THB)</span><strong>{money(quote.paymentAmount ?? 0)}</strong></p> : <><p><span>Subtotal</span><strong>{currencyMoney(inQuoteCurrency(subtotal), quoteCurrency)}</strong></p><p><span>Discount</span><strong>-{currencyMoney(inQuoteCurrency(discount), quoteCurrency)}</strong></p><p><span>VAT added</span><strong>{currencyMoney(inQuoteCurrency(vat), quoteCurrency)}</strong></p><p className="grand-total"><span>Grand Total</span><strong>{currencyMoney(quote.quotedValue ?? inQuoteCurrency(quote.value), quoteCurrency)}</strong></p></>}</div></section>
      <section className="quote-people"><div className="quote-signature-block"><span>Issued By</span><em className="text-signature">{quote.kam}</em><strong>{quote.kam}</strong><small>{displayDate(quote.updatedISO)}</small></div><div><span>Approved By (Customer)</span><strong>{quote.customer}</strong><small>________________</small></div></section></div>
    </div></div>
    <footer className="modal-actions quote-preview-actions no-print">{(invoice || canDownload) ? <button className="outline-button" onClick={printQuote}>{receipt ? "Download Receipt" : `Download / Print ${documentNumber}`}</button> : <span className="download-lock">PDF available after Head KAM approval</span>}{!receipt && quote.invoiceFileKey ? <a className="outline-button" href={`/api/files?key=${encodeURIComponent(quote.invoiceFileKey)}`}>Download Invoice</a> : null}{!receipt && !invoice && editLabel ? <button className="outline-button" onClick={() => onEdit(quote)}>{editLabel}</button> : null}<button className="outline-button" onClick={onClose}>Close</button>{invoice ? invoiceAction ? <button className="primary-button" onClick={invoiceAction.run}>{invoiceAction.label}</button> : null : !receipt && action ? <button className="primary-button" onClick={() => onAction(quote.id, action[1])}>{action[0]}</button> : null}</footer>
  </section></div>;
}

function RequestsView({ quotes, requests, canCreate, currentUserName, onNew, onSelect }: { quotes:QuoteItem[]; requests: RequestItem[]; canCreate: boolean; currentUserName: string; onNew: () => void; onSelect: (item: RequestItem) => void }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const visible = requests.filter((item) => {
    const matchFilter = filter === "All" || (filter === "Mine" && item.sales === currentUserName) || (filter === "Waiting" && item.status === "Pending LS Review");
    return matchFilter && `${item.id} ${item.customerId ?? ""} ${item.customer} ${item.destination}`.toLowerCase().includes(search.toLowerCase());
  });
  return <><ModuleHeader eyebrow="Sales intake" title="Customer Requests" description="Capture customer requirements and route them to LS for export review." action={canCreate ? <button className="primary-button" onClick={onNew}>＋ Create Request</button> : undefined}/>
    <div className="mini-stats"><div><span>Total Requests</span><strong>{requests.length}</strong></div><div><span>Pending LS Review</span><strong>{requests.filter((item) => item.status === "Pending LS Review").length}</strong></div><div><span>LS Confirmed</span><strong>{requests.filter((item) => item.status === "LS Confirmed").length}</strong></div><div><span>Need More Info</span><strong>{requests.filter((item) => item.status === "Need More Info").length}</strong></div></div>
    <div className="table-card"><div className="table-tools"><div className="segmented">{[["All","All"],["Mine","My Requests"],["Waiting","Waiting for LS"]].map(([value,label]) => <button className={filter === value ? "active" : ""} onClick={() => setFilter(value)} key={value}>{label}</button>)}</div><input placeholder="Search customer, Customer ID or Request ID" value={search} onChange={(event) => setSearch(event.target.value)}/></div>{visible.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Request ID</th><th>Customer</th><th>Channel</th><th>Destination</th><th>Items</th><th>Budget</th><th>Sales</th><th>Current Stage</th><th>Created</th></tr></thead><tbody>{visible.map((item) => { const stages=item.currentStages??requestStages(quotes.filter(q=>q.requestId===item.id)); const approved = item.items.filter((product) => isItemApproved(item, product)).length; return <tr key={item.id} onClick={() => onSelect(item)}><td><strong className="id-link">{item.id}</strong></td><td><strong>{item.customer}</strong><small>{item.customerId || "No Customer ID"} · {item.phone}</small></td><td>{item.source}</td><td>{item.destination}</td><td><strong>{approved}/{item.items.length}</strong><small>approved</small></td><td>{money(item.budget)}</td><td>{item.sales}</td><td>{stages.length>1 ? <details onClick={e=>e.stopPropagation()}><summary>{stages.length} orders</summary>{stages.map(q=><small key={q.id}>{q.id} · {q.stage}</small>)}</details> : <Status>{stages[0]?.stage??item.status}</Status>}</td><td>{displayRequestCreated(item)}</td></tr>; })}</tbody></table></div> : <EmptyState title="No customer requests" detail="Create the first request to start the buying workflow." action={canCreate ? <button className="primary-button" onClick={onNew}>Create Request</button> : undefined}/>}</div>
  </>;
}

function RequestDetail({ request, canEdit, canReview, canRequestReReview, onClose, onEdit, onReview, onReReview, onArchive }: { request: RequestItem; onArchive?: () => void; canEdit: boolean; canReview: boolean; canRequestReReview: boolean; onClose: () => void; onEdit: () => void; onReview: (items: RequestProduct[]) => void; onReReview: (item: RequestProduct) => void }) {
  const [items, setItems] = useState<RequestProduct[]>(request.items.map((item) => ({...item, reviewStatus:item.reviewStatus ?? (request.status === "LS Confirmed" ? "Approved" : "Pending"), lsNote:item.lsNote ?? ""})));
  const updateItem = (id: string, patch: Partial<RequestProduct>) => setItems((current) => current.map((item) => item.id === id ? {...item, ...patch} : item));
  const isLocked = (id: string) => {
    const saved = request.items.find((item) => item.id === id);
    return ["Approved","Rejected"].includes(saved?.reviewStatus ?? "") || (!saved?.reviewStatus && request.status === "LS Confirmed");
  };
  return <Modal title={request.id} subtitle="Customer Request and LS Review" onClose={onClose} wide><div className="detail-grid"><section><p className="detail-label">Customer</p><h3>{request.customer}</h3><p>Customer ID: {request.customerId || "–"}<br/>{request.phone}<br/>{request.email}</p></section><section><p className="detail-label">Destination</p><h3>{request.destination}</h3><p>Channel: {request.source}</p></section><section><p className="detail-label">Estimated budget</p><h3>{money(request.budget)}</h3><p>{request.items.length} requested items</p></section><section><p className="detail-label">Status</p><Status>{request.status}</Status><p>Owner: {request.sales}</p></section></div>
    <div className="line-editor-head"><div><strong>LS Review by item</strong><p>Approve only the products that can be shipped. Each item can have a different result.</p></div>{canEdit ? <button className="outline-button" onClick={onEdit}>Edit Request</button> : null}</div>
    <div className="request-review-list">{items.map((item, index) => { const locked = isLocked(item.id); return <article className={`request-review-row${locked ? " review-locked" : ""}`} key={item.id}><span className="line-number">{index + 1}</span><div className="review-product">{item.productImageKey ? <a href={`/api/files?key=${encodeURIComponent(item.productImageKey)}`} target="_blank" rel="noopener noreferrer" aria-label={`ดูรูปเต็ม ${item.name}`}><img className="request-product-image" src={`/api/files?key=${encodeURIComponent(item.productImageKey)}`} alt={item.productImageName ?? item.name}/></a> : null}<span><strong>{item.name}</strong><small>Qty {item.quantity} · {money(item.estimatedAmount)}</small>{item.productImageKey ? <a className="product-image-view-button" href={`/api/files?key=${encodeURIComponent(item.productImageKey)}`} target="_blank" rel="noopener noreferrer" aria-label={`ดูรูปสินค้า ${item.name}`}>ดูรูป ↗</a> : null}{item.storeUrl ? <a href={item.storeUrl} target="_blank" rel="noreferrer">Open store link ↗</a> : null}{locked ? <span className="locked-review-label">{item.reviewStatus === "Rejected" ? "× Rejected" : "✓ Approved"} · Locked</span> : null}{locked && canRequestReReview ? <button className="row-action" type="button" onClick={() => onReReview(item)}>Request Re-review</button> : null}</span></div><label className="field"><span>LS decision</span><select value={item.reviewStatus} disabled={!canReview || locked} onChange={(event) => updateItem(item.id, {reviewStatus:event.target.value as RequestProduct["reviewStatus"]})}><option>Pending</option><option>Approved</option><option>Rejected</option><option>Need More Info</option></select></label><label className="field review-note"><span>Item note</span><input value={item.lsNote ?? ""} disabled={!canReview || locked} onChange={(event) => updateItem(item.id, {lsNote:event.target.value})} placeholder="Reason or restriction"/></label></article>; })}</div>
    <div className="review-box"><div><strong>Request result</strong><Status>{request.status}</Status></div><p>Approved and Rejected decisions are locked. Use Request Re-review with a required reason to reopen only that item while preserving its history.</p><div className="modal-actions"><button className="outline-button" onClick={onClose}>Close</button>{onArchive ? <button className="outline-button" onClick={onArchive}>Delete / Archive Request</button> : null}{canReview ? <button className="primary-button" onClick={() => onReview(items)}>Save LS Review</button> : null}</div></div>
  </Modal>;
}

function QuotationsView({ quotes, canCreate, onNew, onPreview }: { quotes: QuoteItem[]; canCreate: boolean; onNew: () => void; onPreview: (quote: QuoteItem) => void }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const visible = quotes.filter((item) => (filter === "All" || (filter === "Closed" ? item.status.startsWith("Closed -") : item.status === filter)) && `${item.id} ${item.customer}`.toLowerCase().includes(search.toLowerCase()));
  return <><ModuleHeader eyebrow="Commercial workflow" title="Quotations" description="Build, approve, send and track customer quotations." action={canCreate ? <button className="primary-button" onClick={onNew}>＋ Create Quotation</button> : undefined}/>
    <div className="mini-stats"><div><span>Draft</span><strong>{quotes.filter((item) => item.status === "Draft").length}</strong></div><div><span>Pending Approval</span><strong>{quotes.filter((item) => item.status === "Pending Head KAM").length}</strong></div><div><span>Sent to Customer</span><strong>{quotes.filter((item) => item.status === "Sent to Customer").length}</strong></div><div><span>Accepted Value</span><strong>{money(acceptedValue(quotes))}</strong></div></div>
    <div className="table-card"><div className="table-tools"><div className="segmented">{["All","Draft","Pending Head KAM","Sent to Customer","Customer Accepted","Closed"].map((item) => <button className={filter === item ? "active" : ""} onClick={() => setFilter(item)} key={item}>{item}</button>)}</div><input placeholder="Search quotation or customer" value={search} onChange={(event) => setSearch(event.target.value)}/></div>{visible.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Quotation No.</th><th>Customer</th><th>Total</th><th>Intl. Shipping</th><th>KAM</th><th>Valid Until</th><th>Status</th><th>Fulfilment</th><th></th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td><strong className="id-link">{item.id}</strong><small>{item.updated}</small></td><td><strong>{item.customer}</strong></td><td>{money(item.value)}</td><td>{money(item.intl)}</td><td>{item.kam}</td><td>{item.validTo}</td><td><Status>{item.status}</Status></td><td><Status>{item.fulfilmentStatus ?? "Not started"}</Status></td><td><button className="row-action" onClick={() => onPreview(item)}>Preview</button></td></tr>)}</tbody></table></div> : <EmptyState title="No quotations" detail="Create a quotation after LS confirms a customer request." action={canCreate ? <button className="primary-button" onClick={onNew}>Create Quotation</button> : undefined}/>}</div>
  </>;
}

export function taskCenterQueue(tasks: TaskItem[], quotes: QuoteItem[], role: UserRole) {
  const allRoles = ["Admin","Marketing","KAM","Executive"].includes(role);
  return tasks.filter(task => {
    if ((!allRoles && task.role !== role) || task.type === "warehouse_ship") return false;
    if (!["approve_quote","send_quote","confirm_customer"].includes(task.type ?? "")) return true;
    const quote = quotes.find(item => item.id === (task.quoteId ?? task.ref));
    return !quote || isLatestQuoteRevision(quote, quotes);
  });
}

function TasksView({ tasks, quotes, warehouse, role, onAction, onOpenShipment, onReturnSupplierDocuments, onEditTracking, onReceiveTracking }: { tasks: TaskItem[]; quotes: QuoteItem[]; warehouse: WarehouseItem[]; role: UserRole; onAction: (task: TaskItem) => void; onOpenShipment: (key: string) => void; onReturnSupplierDocuments: (task: TaskItem) => void; onEditTracking: (item: WarehouseItem) => void; onReceiveTracking: (task: TaskItem, item: WarehouseItem, numbers: string[]) => void }) {
  const canSeeAll = ["Admin","Marketing","KAM","Executive"].includes(role);
  const [filter, setFilter] = useState(canSeeAll ? "All" : role);
  const [selectedPackages, setSelectedPackages] = useState<Record<string, string[]>>({});
  const roles = canSeeAll ? ["All", "LS", "Head KAM", "FA", "KAM", "OPT"] : [role];
  const permitted = taskCenterQueue(tasks, quotes, role);
  const visible = filter === "All" ? permitted : permitted.filter((task) => task.role === filter);
  return <><ModuleHeader eyebrow="Role-based queue" title="Task Center" description={canSeeAll ? "Open the related record to perform each department's work. Tasks close only after the required action is saved." : "Open the related record to perform your department's work. Tasks cannot be closed from this list."}/>
    <div className="task-tabs">{roles.map((roleName) => <button className={filter === roleName ? "active" : ""} onClick={() => setFilter(roleName)} key={roleName}>{roleName}<span>{(roleName === "All" ? permitted : permitted.filter((task) => task.role === roleName)).length}</span></button>)}</div>
    {visible.length ? <div className="task-grid">{visible.map((task) => {
      const quote = quotes.find((item) => item.id === (task.quoteId ?? task.ref));
      const canAct = role === "Admin" || task.role === role;
      const item = task.type === "warehouse_receive" ? warehouse.find((row) => row.id === (task.warehouseId || task.ref)) : undefined;
      const isNew = Math.abs(Date.now() - task.id) <= 86400000;
      const canReturnFunds = role === "Admin" && canReturnSupplierFundsToKAM(quote, tasks, task, warehouse);
      const trackingNumbers = item?.trackingNumbers ?? [];
      const receivedNumbers = item?.trackingReceivedNumbers ?? [];
      const pendingNumbers = trackingNumbers.filter((number) => !receivedNumbers.includes(number));
      const selectionKey = String(task.id);
      const selectedNumbers = (selectedPackages[selectionKey] ?? []).filter((number) => pendingNumbers.includes(number));
      const hasTrackedReceiving = task.type === "warehouse_receive" && trackingNumbers.length > 0;
      const togglePackage = (number: string) => setSelectedPackages((current) => {
        const selected = current[selectionKey] ?? [];
        return {...current, [selectionKey]: selected.includes(number) ? selected.filter((value) => value !== number) : [...selected, number]};
      });
      return <article className={`task-card${isNew ? " is-new" : ""}`} key={task.id}>
        <div className="task-card-head"><span className="task-badges">{isNew ? <span className="task-new">CREATED · 24H</span> : null}<span className={`priority ${task.priority === "Urgent" ? "urgent" : ""}`}>{task.priority}</span></span><span>{task.role}</span></div>
        <span className="task-stage">{taskStageLabel(task)}</span><h3>{task.type === "issue_invoice" ? "Review and approve Invoice" : task.title}</h3><span className="task-ref">{task.ref}</span>
        <div className="task-meta"><span>Owner<br/><strong>{task.owner}</strong></span><span>Waiting<br/><strong>{task.age}</strong></span></div>
        {hasTrackedReceiving && item ? <div className="parcel-receiving"><div className="parcel-receiving-head"><strong>Parcels · {receivedNumbers.filter((number) => trackingNumbers.includes(number)).length}/{trackingNumbers.length} received</strong><span>Select only parcels that have arrived</span></div>
          <div className="parcel-receiving-list">{trackingNumbers.map((number) => { const received = receivedNumbers.includes(number); return <label className={`parcel-receiving-row${received ? " received" : ""}`} key={number}><input type="checkbox" checked={received || selectedNumbers.includes(number)} disabled={received || !canAct} onChange={() => togglePackage(number)}/><span className="parcel-tracking-number">{number}</span><span className={`parcel-receiving-status${received ? " received" : ""}`}>{received ? "Received" : "Not received"}</span></label>; })}</div>
          {canAct && selectedNumbers.length ? <button className="primary-button parcel-accept-button" onClick={() => onReceiveTracking(task, item, selectedNumbers)}>Accept selected parcels · {selectedNumbers.length}</button> : null}
        </div> : null}
        {item && ["KAM","Admin"].includes(role) ? <button className="outline-button task-open-button" onClick={() => onEditTracking(item)}>{trackingNumbers.length ? "Update parcel tracking" : "Add parcel tracking"}</button> : null}
        {canReturnFunds ? <button className="outline-button task-open-button" onClick={() => onReturnSupplierDocuments(task)}>Send back to KAM for supplier documents</button> : null}
        {canAct && !hasTrackedReceiving ? <button className="outline-button task-open-button" onClick={() => onAction(task)}>Open Task →</button> : !canAct ? <span className="view-only-label">View only · {task.role} action</span> : null}
        {hasTrackedReceiving && canAct && !selectedNumbers.length ? <span className="view-only-label">Select arrived parcels to receive them.</span> : null}
        {(["send_invoice","issue_invoice"].includes(task.type ?? "") && quote?.invoiceFileKey) ? <a className="task-download" href={`/api/files?key=${encodeURIComponent(quote.invoiceFileKey)}`}>↓ Download Invoice · {quote.invoiceFile}</a> : null}
      </article>;
    })}</div> : <EmptyState title="No open tasks" detail="New tasks are created automatically as records move through the workflow."/>}

  </>;
}

function ShipmentQueue({ items, tasks, onOpen }: { items: WarehouseItem[]; tasks: TaskItem[]; onOpen: (key: string) => void }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(0);
  const groups = shipmentGroups(items);
  const filtered = groups.filter((group) => (status === "All" || group.status === status) &&
    group.rows.some((item) => `${item.quoteId ?? ""} ${item.customer} ${item.id} ${item.item}`.toLowerCase().includes(search.trim().toLowerCase())));
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pages - 1);
  return <section className="shipment-queue" aria-label="Shipment order queue">
    <div className="shipment-heading"><div><h3>Shipments · {groups.length} orders</h3><p>One row per order · Oldest received goods first · Other workflow tasks are listed below.</p></div></div>
    <div className="table-card"><div className="table-tools shipment-tools">
      <input aria-label="Search shipment orders" placeholder="Search quotation, customer or goods" value={search} onChange={(event) => {setSearch(event.target.value); setPage(0);}}/>
      <select aria-label="Shipment status" value={status} onChange={(event) => {setStatus(event.target.value); setPage(0);}}>{["All", "Ready to Ship", "Partially Shipped", "Awaiting Receipt"].map((value) => <option key={value}>{value}</option>)}</select>
      <span>{filtered.length} orders</span>
    </div>{filtered.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th>Order / Quotation</th><th>Customer</th><th>Ready / Remaining</th><th>Shipped</th><th>Waiting</th><th>Status</th><th></th></tr></thead><tbody>{filtered.slice(currentPage * 20, (currentPage + 1) * 20).map((group) => {
      const first = group.rows[0];
      const isNew = tasks.some((task) => task.type === "warehouse_ship" && group.ready.some((item) => item.id === task.warehouseId) && Math.abs(Date.now() - task.id) <= 86400000);
      return <tr key={group.key}><td><strong className="id-link">{first.quoteId ?? first.id}</strong>{isNew ? <span className="task-new">✦ NEW</span> : null}</td><td><strong>{first.customer}</strong><small>{[...new Set(group.rows.map((item) => item.destination))].join(", ")}</small></td><td><strong>{group.ready.length} ready / {group.pending.length} remaining</strong><small>{group.pending.length - group.ready.length} awaiting receipt · Product lines, not units</small></td><td>{group.shipped.length} / {group.rows.length}</td><td>{group.oldest === null ? "Awaiting receipt" : `${Math.max(0, Math.floor((Date.now() - group.oldest) / 86400000))} days`}</td><td><Status>{group.status}</Status></td><td><button className="row-action" onClick={() => onOpen(group.key)}>Open Warehouse →</button></td></tr>;
    })}</tbody></table></div><div className="shipment-pagination"><span>Page {currentPage + 1} / {pages}</span><button className="outline-button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><button className="outline-button" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></> : <EmptyState title={groups.length ? "No matching shipment orders" : "No pending shipments"} detail={groups.length ? "Try another customer, quotation or status." : "Orders appear after goods are received and remain until every item is shipped."}/>}</div>
  </section>;
}

function WarehouseView({ items, canOperate, onAccept, onShip }: { items: WarehouseItem[]; canOperate: boolean; onAccept: (item: WarehouseItem) => void; onShip: (item: WarehouseItem) => void }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const withDays = items.map((item) => ({...item, days:item.arrivedISO ? daysInStorage(item.arrivedISO,item.shippedAt?.slice(0,10)) : 0}));
  const visible = withDays.filter((item) => {
    const matchFilter = filter === "All" || (filter === "Expected" && item.status === "Awaiting Receipt") || (filter === "In Warehouse" && ["In Warehouse","Partially Received"].includes(item.status)) || (filter === "Warning" && item.status !== "Shipped" && item.status !== "Awaiting Receipt" && item.days >= 10) || (filter === "Shipped" && item.status === "Shipped");
    return matchFilter && `${item.id} ${item.customer} ${item.item} ${(item.trackingNumbers ?? []).join(" ")}`.toLowerCase().includes(search.toLowerCase());
  });
  const active = withDays.filter((item) => ["In Warehouse","Partially Received"].includes(item.status));
  const expected = withDays.filter((item) => item.status === "Awaiting Receipt");
  return <><ModuleHeader eyebrow="OPT operations" title="Warehouse Aging" description="Expected goods are created automatically after KAM confirms that the goods were ordered."/>
    <div className="aging-summary"><div><strong>{expected.length}</strong><span>Awaiting Receipt</span></div><div><strong>{active.length}</strong><span>In Warehouse</span></div><div className="critical"><strong>{active.filter((item) => item.days === FREE_STORAGE_DAYS).length}</strong><span>Last Free Day</span></div><div><strong>{active.filter((item) => item.days > FREE_STORAGE_DAYS).length}</strong><span>Storage Charge</span></div></div>
    <div className="table-card"><div className="table-tools"><div className="segmented">{["All","Expected","In Warehouse","Warning","Shipped"].map((item) => <button className={filter === item ? "active" : ""} onClick={() => setFilter(item)} key={item}>{item}</button>)}</div><input placeholder="Search goods, customer or Warehouse ID" value={search} onChange={(event) => setSearch(event.target.value)}/></div>{visible.length ? <div className="table-scroll"><table className="data-table warehouse-table"><thead><tr><th>Warehouse ID</th><th>Customer / Goods</th><th>Quotation</th><th>Destination</th><th>Parcel Tracking</th><th>Received / Note</th><th>Storage Aging</th><th>Status</th><th></th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td><strong className="id-link">{item.id}</strong></td><td><strong>{item.item}</strong><small>{item.customer} · Qty {item.quantity ?? 1}</small></td><td>{item.quoteId ?? "–"}</td><td>{item.destination}</td><td>{item.trackingNumbers?.length ? <div className="tracking-list">{item.trackingNumbers.map((number) => <span key={number}>{number}<small className={(item.trackingReceivedNumbers ?? []).includes(number) ? "received" : ""}>{(item.trackingReceivedNumbers ?? []).includes(number) ? "Received" : "Not received"}</small></span>)}</div> : <span className="tracking-empty">Not added</span>}</td><td>{item.arrived || "Not received"}{item.warehouseNote ? <small>{item.warehouseNote}</small> : null}</td><td>{item.status==="Shipped" && !item.shippedAt ? "Shipped · date unavailable" : item.status === "Awaiting Receipt" ? "–" : <div className="aging-cell"><span><strong>{item.days}</strong>/{FREE_STORAGE_DAYS} days</span><div className="aging-track"><i className={item.days >= FREE_STORAGE_DAYS ? "critical" : item.days >= 10 ? "warning" : ""} style={{width:`${Math.min(100, item.days / FREE_STORAGE_DAYS * 100)}%`}}/></div></div>}</td><td><Status>{item.status === "Awaiting Receipt" ? "Awaiting Receipt" : item.status === "Shipped" ? "Shipped" : item.status === "Partially Received" ? "Partially Received" : item.days > FREE_STORAGE_DAYS ? "Storage Charge" : item.days === FREE_STORAGE_DAYS ? "Last Free Day" : item.days >= 10 ? "Warning" : "In Warehouse"}</Status></td><td>{!canOperate ? "View only" : (item.status === "Awaiting Receipt" || item.status === "Partially Received") ? <button className="row-action" onClick={() => onAccept(item)}>{item.status === "Partially Received" ? "Accept remaining" : "Accept Goods"}</button> : item.status === "In Warehouse" ? <button className="row-action" onClick={() => onShip(item)}>Mark as Shipped</button> : "–"}</td></tr>)}</tbody></table></div> : <EmptyState title="No warehouse items" detail="Items will appear here automatically after KAM confirms that the goods were ordered."/>}</div>
  </>;
}

function CustomerConfirmationModal({ quote, onClose, onSubmit }: { quote: QuoteItem; onClose: () => void; onSubmit: (details: { outcome:"Confirmed"|"Not Confirmed"; channel: string; confirmedAt: string; note: string; reason:string }) => void }) {
  const [outcome,setOutcome]=useState<"Confirmed"|"Not Confirmed">("Confirmed");
  const [reason,setReason]=useState<string>("Customer did not respond");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSubmit({outcome, channel:String(data.get("channel")||""), confirmedAt:String(data.get("confirmedAt")||""), note:String(data.get("note") || ""), reason:outcome === "Not Confirmed" ? reason : ""});
  };
  return <Modal title="Record Customer Decision" subtitle={`${quote.id} · KAM internal action only`} onClose={onClose}><form onSubmit={submit}><div className="internal-note"><strong>Customer access is not required.</strong><p>KAM records whether the customer confirmed the quotation or declined to proceed.</p></div><div className="form-grid"><label className="field field-wide"><span>Customer decision *</span><select value={outcome} onChange={(event)=>setOutcome(event.target.value as typeof outcome)}><option>Confirmed</option><option>Not Confirmed</option></select></label>{outcome === "Confirmed" ? <><label className="field"><span>Confirmation channel *</span><select name="channel">{sources.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Confirmation date and time *</span><input name="confirmedAt" type="datetime-local" defaultValue={new Date().toISOString().slice(0,16)} required/></label></> : <label className="field field-wide"><span>Reason for closing order *</span><select value={reason} onChange={(event)=>setReason(event.target.value)}>{ORDER_CLOSURE_REASONS.map((item) => <option key={item}>{item}</option>)}</select></label>}<label className="field field-wide"><span>{outcome === "Confirmed" ? "Internal note" : reason === "Other" ? "Please describe the reason *" : "Additional details (optional)"}</span><textarea name="note" rows={3} placeholder={outcome === "Confirmed" ? "Reference message, contact person or other details" : "Add context for reporting and audit"} required={outcome === "Not Confirmed" && reason === "Other"}/></label></div><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">Review Decision</button></div></form></Modal>;
}

function TaskFileModal({ task, quote, exchangeRates, onClose, onSubmit }: { task: TaskItem; quote?: QuoteItem; exchangeRates:ExchangeRateItem[]; onClose: () => void; onSubmit: (details: TaskFileDetails) => void }) {
  const isInvoice = task.type === "issue_invoice";
  const [invoiceCurrency,setInvoiceCurrency] = useState(quote?.currency ?? "THB");
  const invoiceChoices = invoiceCurrencyChoices(exchangeRates,quote,todayISO());
  const paymentChoices = paymentCurrencyChoices(quote);
  const [paymentCurrency,setPaymentCurrency] = useState(quote?.invoiceCurrency ?? quote?.currency ?? "THB");
  const [paymentOutcome,setPaymentOutcome]=useState<"Paid"|"Not Paid">("Paid");
  const [nonPaymentReason,setNonPaymentReason]=useState<string>("Customer did not respond");
  const [uploading, setUploading] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!isInvoice && paymentOutcome === "Not Paid") {
      const data=new FormData(form);
      const note=String(data.get("nonPaymentNote")||"").trim();
      if(nonPaymentReason === "Other" && !note){setError("Enter the reason details.");return;}
      onSubmit({paymentOutcome:"Not Paid",nonPaymentReason:`${nonPaymentReason}${note ? ` · ${note}` : ""}`,orderClosureReason:nonPaymentReason,orderClosureDetails:note || undefined});
      return;
    }
    if (!file) {setError("Please select the required file.");return;}
    let invoice:ReturnType<typeof invoiceFields> | undefined;
    let payment:ReturnType<typeof paymentFields> | undefined;
    if (isInvoice) {
      try { if (!quote) throw new Error("Quotation unavailable."); invoice=invoiceFields(quote,new FormData(form).get("invoiceAmount"),invoiceCurrency,invoiceChoices); }
      catch (reason) {setError((reason as Error).message);return;}
    } else if (paymentOutcome === "Paid") {
      try { if (!quote) throw new Error("Quotation unavailable."); payment=paymentFields(quote,new FormData(form).get("paymentAmount"),paymentCurrency,paymentChoices); }
      catch (reason) {setError((reason as Error).message);return;}
    }
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("quoteId", task.quoteId ?? task.ref);
      body.append("kind", isInvoice ? "invoice" : "payment-slip");
      const response = await fetch("/api/files", {method:"POST", body});
      const responseText = await response.text();
      let result: { key?: string; fileName?: string; error?: string } = {};
      try { result = JSON.parse(responseText) as typeof result; } catch { result.error = responseText || `Upload failed (${response.status})`; }
      if (!response.ok || !result.key) throw new Error(result.error ?? "Upload failed");
      const data = new FormData(form);
      onSubmit({fileName:result.fileName ?? file.name, fileKey:result.key, invoiceNumber:isInvoice ? String(data.get("invoiceNumber") || "") : undefined, ...invoice, ...payment, paymentOutcome:!isInvoice ? "Paid" : undefined, paymentDate:!isInvoice ? String(data.get("paymentDate") || todayISO()) : undefined, paymentMethod:!isInvoice ? String(data.get("paymentMethod") || "Customer Bank Transfer") : undefined});
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Upload failed"); }
    finally { setUploading(false); }
  };
  return <Modal title={isInvoice ? "Upload Invoice" : "Record Customer Payment"} subtitle={`${task.ref} · ${task.role} task`} onClose={onClose}><form onSubmit={submit}>{isInvoice ? <div className="form-grid"><label className="field"><span>Invoice number *</span><input name="invoiceNumber" maxLength={100} placeholder="Enter invoice number" title="Enter the invoice number exactly as shown in the accounting system" required/></label><label className="field"><span>Invoice amount ({invoiceCurrency}) *</span><input name="invoiceAmount" type="number" min="0" step="0.01" defaultValue={invoiceDefaultAmount(quote)} required/></label><label className="field"><span>Invoice currency *</span><select name="invoiceCurrency" value={invoiceCurrency} onChange={(event)=>setInvoiceCurrency(event.target.value)} required>{invoiceChoices.map(currency=><option key={currency} value={currency}>{currency}</option>)}</select></label></div> : <><label className="field field-wide"><span>Customer payment status *</span><select value={paymentOutcome} onChange={(event)=>setPaymentOutcome(event.target.value as typeof paymentOutcome)}><option>Paid</option><option>Not Paid</option></select></label>{paymentOutcome === "Paid" ? <div className="form-grid"><label className="field"><span>Customer payment amount ({paymentCurrency}) *</span><input name="paymentAmount" type="number" min="0" step="0.01" required/></label><label className="field"><span>Payment currency *</span><select value={paymentCurrency} onChange={(event)=>setPaymentCurrency(event.target.value)}>{paymentChoices.map(currency=><option key={currency} value={currency}>{currency}</option>)}</select></label><label className="field"><span>Customer payment date *</span><input name="paymentDate" type="date" defaultValue={todayISO()} required/></label><label className="field field-wide"><span>Customer payment method *</span><select name="paymentMethod"><option>Customer Bank Transfer</option><option>QR Payment</option><option>Card / Online Payment</option><option>Cash</option><option>Other</option></select></label><p className="field-hint field-wide">Saved rate: 1 {paymentCurrency} = {paymentCurrency === "THB" ? "1" : quote?.invoiceExchangeRate ?? quote?.exchangeRate ?? "–"} THB. FA reconciliation uses the THB equivalent.</p></div> : <div className="form-grid"><label className="field field-wide"><span>Reason for closing order *</span><select value={nonPaymentReason} onChange={(event)=>setNonPaymentReason(event.target.value)}>{ORDER_CLOSURE_REASONS.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field field-wide"><span>{nonPaymentReason === "Other" ? "Please describe the reason *" : "Additional details (optional)"}</span><textarea name="nonPaymentNote" rows={3} placeholder="Add context for reporting and audit" required={nonPaymentReason === "Other"}/></label></div>}</>}{isInvoice || paymentOutcome === "Paid" ? <label className="file-drop"><span className="file-type">FILE</span><strong>{selectedFileName || (isInvoice ? "Select an invoice file in any format" : "Select customer payment evidence in any format")}</strong><span className="file-cta">{selectedFileName ? "Change file" : "Choose file"}</span><input className="file-input" name="file" type="file" onChange={(event) => setSelectedFileName(event.target.files?.[0]?.name ?? "")} required/></label> : <div className="internal-note"><strong>This will close the order.</strong><p>The payment task will be removed and no FA verification or purchasing task will be created.</p></div>}{error ? <p className="form-error">{error}</p> : null}<div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={uploading}>{uploading ? "Uploading…" : "Review & Continue"}</button></div></form></Modal>;
}

async function uploadWorkflowFile(file: File, quoteId: string, kind: string) {
  const body = new FormData(); body.append("file", file); body.append("quoteId", quoteId); body.append("kind", kind);
  const response = await fetch("/api/files", {method:"POST", body});
  const responseText = await response.text();
  let result: {key?:string;fileName?:string;error?:string} = {};
  try { result = JSON.parse(responseText) as typeof result; } catch { result.error = responseText || `Upload failed (${response.status})`; }
  if (!response.ok || !result.key) throw new Error(result.error ?? "Upload failed");
  return {fileName:result.fileName ?? file.name, fileKey:result.key};
}

async function uploadWorkflowFiles(files: File[], quoteId: string, kind: string): Promise<SupplierDocument[]> {
  if (!files.length) return [];
  const uploaded: SupplierDocument[] = [];
  for (const file of files) uploaded.push(await uploadWorkflowFile(file, quoteId, kind));
  return uploaded;
}

function canPreviewSupplierDocument(fileName: string) {
  return /\.(?:pdf|png|jpe?g|webp)$/i.test(fileName);
}

function FADisbursementModal({ task, quote, onClose, onSubmit }: { task: TaskItem; quote?: QuoteItem; onClose: () => void; onSubmit: (details: { route:"Direct to Supplier"|"Transfer to KAM"; amount:number; date:string; note:string; fileName?:string; fileKey?:string }) => void }) {
  const [route, setRoute] = useState<"Direct to Supplier"|"Transfer to KAM">("Direct to Supplier");
  const [uploading, setUploading] = useState(false); const [error, setError] = useState("");
  const submit = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form=event.currentTarget; const data=new FormData(form);
    const file=(form.elements.namedItem("file") as HTMLInputElement | null)?.files?.[0];
    if (route === "Transfer to KAM" && !file) {setError("Attach the transfer evidence when transferring funds to KAM."); return;}
    const amount=Number(data.get("amount")||0);
    if (!Number.isFinite(amount) || amount <= 0) {setError("Enter a positive amount to release."); return;}
    setUploading(true); setError("");
    try {
      const uploaded=route === "Transfer to KAM" && file ? await uploadWorkflowFile(file, task.quoteId ?? task.ref, "fa-transfer-slip") : {};
      onSubmit({route, amount, date:String(data.get("date")||todayISO()), note:String(data.get("note")||""), ...uploaded});
    } catch(reason){setError(reason instanceof Error ? reason.message : "Upload failed");}
    finally{setUploading(false);}
  };
  const requestedAmount=quote?.supplierRequestedAmount ?? quote?.supplierPaymentAmount;
  return <Modal title="Release Funds for Purchase" subtitle={task.ref + " · Finance & Accounting"} onClose={onClose}><form onSubmit={submit}>
    {quote?.supplierDocuments?.length ? <section className="internal-note"><strong>Supplier documents from KAM</strong>{requestedAmount != null ? <p>Supplier amount requested: {money(requestedAmount)}</p> : null}<div className="supplier-document-list">{quote.supplierDocuments.map((item)=>{const fileUrl="/api/files?key="+encodeURIComponent(item.fileKey);const previewable=canPreviewSupplierDocument(item.fileName);return <div className="supplier-document-row" key={item.fileKey}><div className="supplier-document-info">{previewable ? <a className="supplier-document-name" href={fileUrl+"&view=1"} target="_blank" rel="noopener noreferrer">{item.fileName}</a> : <strong className="supplier-document-name">{item.fileName}</strong>}<small>{previewable ? "Click the file name or View to preview" : "Download this file type to open it"}</small></div><div className="supplier-document-actions">{previewable ? <a className="outline-button" href={fileUrl+"&view=1"} target="_blank" rel="noopener noreferrer">View</a> : null}<a className="outline-button" href={fileUrl+"&download=1"} download>Download</a></div></div>;})}</div></section> : null}
    <div className="form-grid">
      <label className="field field-wide"><span>Payment route *</span><select value={route} onChange={(event)=>setRoute(event.target.value as typeof route)}><option>Direct to Supplier</option><option>Transfer to KAM</option></select></label>
      <label className="field"><span>Amount (THB) *</span><input name="amount" type="number" min="0.01" step="0.01" defaultValue={requestedAmount ?? ""} required/></label>
      <label className="field"><span>Payment date *</span><input name="date" type="date" defaultValue={todayISO()} required/></label>
      <label className="field field-wide"><span>FA note</span><textarea name="note" rows={3} placeholder="Supplier, reference number or payment details"/></label>
    </div>
    {route === "Transfer to KAM" ? <label className="file-drop"><span className="file-type">FILE</span><strong>Transfer evidence is required</strong><span className="file-cta">Choose file</span><input className="file-input" name="file" type="file" required/></label> : <div className="internal-note"><strong>Direct to Supplier: no attachment is required.</strong></div>}
    {error?<p className="form-error">{error}</p>:null}
    <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={uploading}>{uploading?(route === "Transfer to KAM"?"Uploading…":"Saving…"):"Continue to Confirmation"}</button></div>
  </form></Modal>;
}

function ProcurementModal({ task, quote, onClose, onSubmit }: { task: TaskItem; quote?: QuoteItem; onClose: () => void; onSubmit: (details: { method: string; amount: number; supplierDocuments?:SupplierDocument[]; supplierPaymentSlips?:SupplierDocument[] }) => void }) {
  const isSupplierDocumentTask = task.type === "submit_supplier_documents";
  const requiresSlip = quote?.supplierFundingRoute === "Transfer to KAM";
  const [uploading,setUploading]=useState(false); const [error,setError]=useState(""); const [selectedFiles,setSelectedFiles]=useState<string[]>([]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form=event.currentTarget; const data=new FormData(form);
    const files=Array.from((form.elements.namedItem("files") as HTMLInputElement | null)?.files ?? []);
    if((isSupplierDocumentTask || requiresSlip)&&!files.length){setError(isSupplierDocumentTask ? "Select at least one supplier document." : "Supplier payment evidence is required because FA transferred the funds to KAM.");return;}
    const amount=Number(data.get("amount")||0);
    if(!Number.isFinite(amount)||amount<=0){setError(isSupplierDocumentTask ? "Enter the total amount shown on the supplier documents." : "Enter the total amount actually paid to the supplier.");return;}
    setUploading(true);setError("");
    try {
      if(isSupplierDocumentTask){
        const supplierDocuments=await uploadWorkflowFiles(files,task.quoteId??task.ref,"supplier-document");
        onSubmit({method:"Supplier Documents Submitted",amount,supplierDocuments});
      } else {
        const supplierPaymentSlips=requiresSlip?await uploadWorkflowFiles(files,task.quoteId??task.ref,"supplier-payment-slip"):[];
        onSubmit({method:requiresSlip ? String(data.get("method") || "Bank Transfer") : "FA Paid Supplier Directly",amount,supplierPaymentSlips});
      }
    } catch(reason){setError(reason instanceof Error?reason.message:"Upload failed");}
    finally{setUploading(false);}
  };
  const title=isSupplierDocumentTask ? "Submit Supplier Documents" : requiresSlip ? "Record Supplier Payment" : "Confirm Goods Ordered";
  return <Modal title={title} subtitle={task.ref + " · KAM procurement"} onClose={onClose}><form onSubmit={submit}>
    {isSupplierDocumentTask ? <>
      <div className="internal-note"><strong>Send supplier documents to FA before funds are released.</strong><p>Attach supplier quotations, invoices or pro-forma invoices, and enter the total amount shown on them. After FA records the payment, the order moves directly to OPT.</p></div>
      <div className="form-grid"><label className="field field-wide"><span>Total supplier amount on documents / ยอดรวมตามเอกสาร Supplier (THB) *</span><input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="Enter the total amount" defaultValue={quote?.supplierRequestedAmount ?? ""} required/><small>Required for FA review. This amount is saved with the supplier documents.</small></label></div>
      <label className="file-drop"><span className="file-type">FILES</span><strong>{selectedFiles.length ? selectedFiles.join(", ") : "Select one or more supplier documents"}</strong><span className="file-cta">Choose files</span><input className="file-input" name="files" type="file" multiple required accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" onChange={(event)=>setSelectedFiles(Array.from(event.target.files ?? []).map(file=>file.name))}/></label>
    </> : <>
      {!requiresSlip ? <div className="internal-note"><strong>FA paid the supplier directly.</strong><p>Confirm the actual total amount paid to the supplier. The amount released by FA is prefilled for reference.</p></div> : null}
      <div className="form-grid">
        {requiresSlip ? <label className="field field-wide"><span>Supplier payment method *</span><select name="method"><option>Bank Transfer</option><option>QR Payment</option><option>COD</option><option>Card / Online Payment</option><option>Cash</option><option>Other</option></select></label> : null}
        <label className="field field-wide"><span>Total amount paid to Supplier (THB) *</span><input name="amount" type="number" min="0.01" step="0.01" defaultValue={quote?.supplierFundingAmount ?? ""} required/><small>Enter the actual total paid; check it against the supplier documents.</small></label>
      </div>
      {requiresSlip ? <label className="file-drop"><span className="file-type">FILES</span><strong>{selectedFiles.length ? selectedFiles.join(", ") : "Supplier payment evidence is required"}</strong><span className="file-cta">Choose files</span><input className="file-input" name="files" type="file" multiple required accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(event)=>setSelectedFiles(Array.from(event.target.files ?? []).map(file=>file.name))}/></label> : null}
    </>}
    {error?<p className="form-error">{error}</p>:null}
    <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={uploading}>{uploading?(requiresSlip||isSupplierDocumentTask?"Uploading…":"Saving…"):isSupplierDocumentTask ? "Submit Documents & Amount to FA" : "Review Amount & Order"}</button></div>
  </form></Modal>;
}

function TrackingNumbersModal({ item, onClose, onSave }: { item: WarehouseItem; onClose:()=>void; onSave:(numbers:string[])=>void }) {
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const data=new FormData(event.currentTarget);const numbers=String(data.get("trackingNumbers")||"").split(/[\n,;]+/).map((value)=>value.trim()).filter(Boolean);onSave([...new Set(numbers)]);};
  return <Modal title="Parcel tracking" subtitle={`${item.id} · ${item.item}`} onClose={onClose}><form onSubmit={submit}><label className="field field-wide"><span>Tracking number(s)</span><textarea name="trackingNumbers" rows={6} defaultValue={(item.trackingNumbers??[]).join("\n")} placeholder="Enter one tracking number per line"/><small>OPT will see these numbers in the goods receiving task. Separate multiple numbers with new lines or commas.</small></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">Save tracking</button></div></form></Modal>;
}

function WarehouseReceiveModal({ item, trackingNumbers = [], onClose, onSubmit }: { item: WarehouseItem; trackingNumbers?: string[]; onClose:()=>void; onSubmit:(note:string)=>void }) {
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const data=new FormData(event.currentTarget);onSubmit(String(data.get("note")||""));};
  return <Modal title={trackingNumbers.length ? "Accept Parcel(s) into Warehouse" : "Accept Goods into Warehouse"} subtitle={`${item.id} · ${item.item}`} onClose={onClose}><form onSubmit={submit}>{trackingNumbers.length ? <div className="internal-note"><strong>Selected tracking number(s)</strong><p>{trackingNumbers.join(" · ")}</p></div> : item.trackingNumbers?.length ? <div className="internal-note"><strong>Parcel tracking</strong><p>{item.trackingNumbers.join(" · ")}</p><small>All listed parcels will be accepted together.</small></div> : null}<div className="internal-note"><strong>Inspect before accepting.</strong><p>Record damage, missing quantity, packaging condition or any other observation.</p></div><label className="field field-wide"><span>Warehouse note (optional)</span><textarea name="note" rows={5} placeholder="Example: Outer box dented; product quantity complete"/></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">Continue to Confirmation</button></div></form></Modal>;
}

function ConfirmActionModal({ confirmation, onClose }: { confirmation: Confirmation; onClose: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const confirm = async () => {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError("");
    try { await confirmation.onConfirm(); onClose(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Save failed. Please try again."); }
    finally { busy.current = false; setSaving(false); }
  };
  return <div className="modal-backdrop confirmation-backdrop" role="presentation"><section className="modal confirmation-modal" role="alertdialog" aria-modal="true" aria-label={confirmation.title}><header className="modal-head"><div><h3>{confirmation.title}</h3><p>Please review before continuing.</p></div><button className="modal-close" disabled={saving} onClick={onClose} aria-label="Close">×</button></header><div className="modal-body"><div className="confirm-box"><span>!</span><h3>Are you sure?</h3><p>{confirmation.message}</p></div>{error ? <p className="form-error" role="alert">{error}</p> : null}{saving ? <p role="status">Saving… Please keep this page open.</p> : null}<div className="modal-actions"><button className="outline-button" disabled={saving} onClick={onClose}>Cancel</button><button className="primary-button" disabled={saving} onClick={confirm}>{saving ? "Saving…" : confirmation.confirmLabel}</button></div></div></section></div>;
}

type ExportRow = Record<string, string | number>;
const exportValue = (value: string | number) => String(value ?? "");
function downloadRows(rows: ExportRow[], name: string, format: "csv" | "xls") {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  let content: string;
  let type: string;
  if (format === "csv") {
    content = "\ufeff" + [headers, ...rows.map((row) => headers.map((header) => exportValue(row[header])))].map((line) => line.map((cell) => `"${cell.replaceAll('"','""')}"`).join(",")).join("\n");
    type = "text/csv;charset=utf-8";
  } else {
    const esc = (value: string) => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    content = `<!doctype html><html><head><meta charset="utf-8"></head><body><table><thead><tr>${headers.map((header) => `<th>${esc(header)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${headers.map((header) => `<td>${esc(exportValue(row[header]))}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
    type = "application/vnd.ms-excel;charset=utf-8";
  }
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement("a"); link.href = url; link.download = `${name}.${format}`; link.click(); URL.revokeObjectURL(url);
}

function ExportButtons({ rows, name }: { rows: ExportRow[]; name: string }) {
  return <div className="export-buttons"><button className="outline-button" disabled={!rows.length} onClick={() => downloadRows(rows, name, "csv")}>Export CSV</button><button className="primary-button" disabled={!rows.length} onClick={() => downloadRows(rows, name, "xls")}>Export Excel</button></div>;
}

function CancelOrderModal({ order, correction, itemType = "order", onClose, onSubmit }: { order: {id:string; customer:string}; correction?:{reason:string;details:string}; itemType?: "order" | "request"; onClose: () => void; onSubmit: (reason: string, details: string) => void }) {
  const [reason, setReason] = useState<string>(correction?.reason || ORDER_CLOSURE_REASONS[0]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const details = String(new FormData(event.currentTarget).get("details") ?? "").trim();
    if (reason === "Other" && !details) return;
    onSubmit(reason, details);
  };
  return <Modal title={correction ? "Edit Cancellation" : `Close / Cancel ${itemType === "order" ? "Order" : "Request"}`} subtitle={`${order.id} · ${order.customer}`} onClose={onClose}><form onSubmit={submit}>
    {!correction && <div className="internal-note"><strong>This will stop the {itemType} workflow.</strong><p>Open tasks will be removed. Saved request details, quotations, invoices, payment evidence, shipment details and audit history will remain available.</p></div>}
    <label className="field field-wide"><span>Reason for closing / cancelling *</span><select value={reason} onChange={(event) => setReason(event.target.value)} required>{[...new Set([...(correction?.reason?[correction.reason]:[]),...ORDER_CLOSURE_REASONS])].map((item) => <option key={item}>{item}</option>)}</select></label>
    {(correction || reason === "Other") ? <label className="field field-wide"><span>{reason==="Other"?"Please describe the reason *":"Notes"}</span><textarea name="details" rows={3} maxLength={500} placeholder="Enter a short explanation" defaultValue={correction?.details} required={reason==="Other"}/></label> : null}
    <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>{correction?"Cancel":`Keep ${itemType} open`}</button><button className="primary-button danger-action" type="submit">{correction?"Save changes":"Review Cancellation"}</button></div>
  </form></Modal>;
}

function PreQuotationRequests({ requests, canCancel, onCancel }: { requests: RequestItem[]; canCancel: boolean; onCancel: (request: RequestItem) => void }) {
  if (!requests.length) return null;
  return <article className="panel prequote-orders"><div className="panel-head"><div><h3 className="panel-title">Requests Before Quotation</h3><p className="panel-subtitle">Early-stage requests without a quotation yet</p></div><Status>{[requests.filter(item=>item.status !== "Cancelled").length, "open ·", requests.filter(item=>item.status === "Cancelled").length, "closed"].join(" ")}</Status></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Request</th><th>Customer</th><th>Destination</th><th>Stage / Closure Reason</th><th></th></tr></thead><tbody>{requests.map((request) => <tr key={request.id}><td><strong>{request.id}</strong></td><td>{request.customer}</td><td>{request.destination}</td><td><Status>{request.status}</Status>{request.closureReason ? <small>{request.closureReason}{request.closureDetails ? ` · ${request.closureDetails}` : ""}</small> : null}</td><td>{canCancel && request.status !== "Cancelled" ? <button className="row-action danger" onClick={() => onCancel(request)}>Close / Cancel</button> : request.status === "Cancelled" ? "Closed" : "–"}</td></tr>)}</tbody></table></div></article>;
}

function OrderCenterView({ data, role, openInvoice, editCancellation, canCancel, onCancel, onCancelRequest }: { role: UserRole; openInvoice: (quote:QuoteItem,edit:boolean)=>void; editCancellation:(quote:QuoteItem)=>void; data: AppData; canCancel: boolean; onCancel: (quote: QuoteItem) => void; onCancelRequest: (request: RequestItem) => void }) {
  const [search, setSearch] = useState("");
  const filtered = data.quotes.filter((quote) => `${quote.id} ${quote.customer} ${quote.requestId} ${quote.invoiceNumber ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const [selectedId, setSelectedId] = useState(data.quotes[0]?.id ?? "");
  const quote = filtered.find((item) => item.id === selectedId) ?? filtered[0];
  const unquotedRequests = data.requests.filter((request) => !request.deletedAt && !data.quotes.some((item) => item.requestId === request.id));
  if (!data.quotes.length) return <><ModuleHeader eyebrow="Order Management" title="Order Management" description="Track and close customer requests before quotation and orders through payment, warehouse and shipment."/><PreQuotationRequests requests={unquotedRequests} canCancel={canCancel} onCancel={onCancelRequest}/>{unquotedRequests.length ? null : <EmptyState title="No orders or requests" detail="Requests appear here before the first quotation is created."/>}</>;
  const request = data.requests.find((item) => item.id === quote?.requestId);
  const warehouse = data.warehouse.filter((item) => item.quoteId === quote?.id);
  const tasks = data.tasks.filter((item) => item.quoteId === quote?.id || item.ref === quote?.id || item.ref === quote?.requestId);
  const refs = new Set([quote?.id, quote?.requestId, ...warehouse.map((item) => item.id)].filter(Boolean));
  const audit = data.audit.filter((item) => refs.has(item.ref)).slice(0,30);
  const stages = [
    ["Request", request?.status ?? "Unavailable", Boolean(request)],
    ["Quotation", quote?.status ?? "Unavailable", !["Draft","Pending Head KAM"].includes(quote?.status ?? "")],
    ["Customer", quote?.customerConfirmedAt ? "Confirmed" : "Waiting", Boolean(quote?.customerConfirmedAt)],
    ["Invoice", quote?.invoiceNumber ?? "Waiting", Boolean(quote?.invoiceNumber)],
    ["Payment", quote?.paymentStatus ?? "Waiting", quote?.paymentStatus === "Verified"],
    ["Warehouse", quote?.fulfilmentStatus ?? "Not started", warehouse.length > 0],
    ["Shipment", quote?.fulfilmentStatus === "Shipped" ? "Complete" : "Waiting", quote?.fulfilmentStatus === "Shipped"],
  ] as const;
  const isCancelled = quote?.status === "Cancelled" || (quote?.status?.startsWith("Closed -") ?? false) || quote?.fulfilmentStatus === "Order Cancelled" || quote?.fulfilmentStatus === "Order Closed";
  return <><ModuleHeader eyebrow="Order Management" title="Order Management" description="Track each request and order through every stage. Admin, Marketing and KAM can close or cancel with a recorded reason."/><PreQuotationRequests requests={unquotedRequests} canCancel={canCancel} onCancel={onCancelRequest}/>
    <div className="order-center-layout"><aside className="order-list-panel"><input aria-label="Search orders" placeholder="Search quotation, customer, invoice" value={search} onChange={(event) => setSearch(event.target.value)}/>{filtered.map((item) => <button key={item.id} className={item.id === quote?.id ? "active" : ""} onClick={() => setSelectedId(item.id)}><strong>{item.id}</strong><span>{item.customer}</span><small>{item.fulfilmentStatus ?? item.status}</small></button>)}</aside>
      {quote ? <section className="order-detail-panel"><header className="order-detail-head"><div><p className="eyebrow">Main reference</p><h2>{quote.id}</h2><p>{quote.customer} · {request?.destination ?? "–"} · KAM: {quote.kam}</p></div><div className="order-header-actions"><Status>{quote.fulfilmentStatus ?? quote.status}</Status>{canCancel && !isCancelled ? <button className="outline-button danger-action" onClick={() => onCancel(quote)}>Close / Cancel Order</button> : null}</div></header>
        {isCancelled ? <div className="order-cancelled-banner"><strong>Order closed / cancelled</strong>{role==="Admin" && <button className="outline-button" style={{justifySelf:"start",alignSelf:"start"}} onClick={()=>editCancellation(quote)}>Edit Cancellation</button>}<span>{quote.orderClosureReason ?? quote.customerNonPaymentReason ?? "Reason not recorded"}{quote.orderClosureDetails ? ` · ${quote.orderClosureDetails}` : ""}</span><small>{quote.orderClosedAt ? displayDate(quote.orderClosedAt.slice(0,10)) : ""}{quote.orderClosedBy ? ` · ${quote.orderClosedBy}` : ""}</small></div> : null}
        <div className="order-stage-track">{stages.map(([name, value, done], index) => <div className={done ? "done" : ""} key={name}><i>{done ? "✓" : index + 1}</i><span><strong>{name}</strong><small>{value}</small></span></div>)}</div>
        <div className="order-summary-grid"><article><span>Request</span><strong>{quote.requestId}</strong><small>{request?.items?.length ?? 0} items · {request?.status ?? "–"}</small></article><article><span>Quotation Total</span><strong>{money(quote.value)}</strong><small>International Shipping {money(quote.intl)}</small></article><article><span>Invoice / Payment</span><strong>{quote.invoiceNumber ?? "Not issued"}</strong><small>{quote.paymentStatus ?? "Awaiting payment"}</small></article><article><span>Warehouse</span><strong>{warehouse.filter((item) => item.status === "Shipped").length}/{warehouse.length} shipped</strong><small>{warehouse.filter((item) => item.status === "In Warehouse").length} currently in warehouse</small></article></div>
        <div className="order-columns"><article className="order-section"><h3>Open Tasks</h3>{tasks.length ? tasks.map((task) => <div className="order-row" key={task.id}><span><strong>{task.title}</strong><small>{task.role} · {task.owner}</small></span><Status>{task.priority}</Status></div>) : <p className="order-empty">No open task for this order.</p>}</article>
          <article className="order-section"><h3>Documents</h3>{quote.generatedInvoice ? <div className="order-row"><button className="outline-button" onClick={()=>openInvoice(quote,false)}>View Invoice</button>{(["Admin","FA"].includes(role) || (role==="KAM" && !quote.generatedInvoice.approvedAt && !quote.generatedInvoice.sentAt && !isCancelled)) ? <button className="outline-button" onClick={()=>openInvoice(quote,true)}>Edit Invoice</button> : null}</div> : quote.invoiceFileKey ? <a className="order-document" href={`/api/files?key=${encodeURIComponent(quote.invoiceFileKey)}`}><span><strong>{quote.invoiceNumber ?? "Invoice"}</strong><small>{quote.invoiceFile}</small></span><b>Download</b></a> : <p className="order-empty">Invoice not uploaded.</p>}{quote.paymentSlipKey ? <a className="order-document" href={`/api/files?key=${encodeURIComponent(quote.paymentSlipKey)}`}><span><strong>Customer Payment Slip</strong><small>{quote.paymentSlip}</small></span><b>Download</b></a> : null}{quote.supplierDocuments?.map((item)=><a className="order-document" key={item.fileKey} href={`/api/files?key=${encodeURIComponent(item.fileKey)}`}><span><strong>Supplier Document</strong><small>{item.fileName}</small></span><b>Download</b></a>)}{(quote.supplierPaymentSlips ?? (quote.supplierPaymentSlipKey ? [{fileName:quote.supplierPaymentSlip ?? "Supplier Payment Evidence",fileKey:quote.supplierPaymentSlipKey}] : [])).map((item)=><a className="order-document" key={item.fileKey} href={`/api/files?key=${encodeURIComponent(item.fileKey)}`}><span><strong>Supplier Payment Evidence</strong><small>{item.fileName}</small></span><b>Download</b></a>)}</article></div>
        <article className="order-section"><h3>Warehouse Items</h3>{warehouse.length ? warehouse.map((item) => <div className="order-row" key={item.id}><span><strong>{item.item}</strong><small>{item.id} · Qty {item.quantity ?? 1}{item.status==="Shipped" && !item.shippedAt ? " · Shipped date unavailable" : item.arrivedISO ? ` · ${daysInStorage(item.arrivedISO,item.shippedAt?.slice(0,10))} days in storage` : ""}</small></span><Status>{item.status}</Status></div>) : <p className="order-empty">Warehouse items will be created automatically after Payment Verified and KAM confirms Goods Ordered.</p>}</article>
        <article className="order-section audit-section"><h3>Audit Log</h3>{audit.length ? audit.map((event) => <div className="audit-row" key={event.id}><time>{new Date(event.createdAt).toLocaleString("en-GB")}</time><span><strong>{event.action}</strong><small>{event.entityType} · {event.details}</small></span><span><strong>{event.actor}</strong><small>{event.actorRole}</small></span></div>) : <p className="order-empty">Audit events will appear after the next saved action.</p>}</article>
      </section> : null}</div>
  </>;
}

function ReconciliationEditModal({ quote, onClose, onSubmit }: { quote: QuoteItem; onClose: () => void; onSubmit: (details: {invoiceAmount:number; invoiceEnteredAmount:number; invoiceCurrency:string; invoiceExchangeRate:number; paymentAmount:number; paymentEnteredAmount:number; paymentCurrency:string; paymentExchangeRate:number; note:string}) => void }) {
  const invoiceCurrency = quote.invoiceCurrency ?? quote.currency ?? "THB";
  const invoiceExchangeRate = invoiceCurrency === "THB" ? 1 : quote.invoiceExchangeRate ?? quote.exchangeRate ?? 0;
  const [invoiceEnteredAmount, setInvoiceEnteredAmount] = useState(quote.invoiceEnteredAmount ?? (invoiceExchangeRate > 0 ? (quote.invoiceAmount ?? quote.value) / invoiceExchangeRate : quote.invoiceAmount ?? quote.value));
  const invoiceAmount = Math.round((invoiceEnteredAmount * invoiceExchangeRate + Number.EPSILON) * 100) / 100;
  const paymentChoices = paymentCurrencyChoices(quote);
  const [paymentCurrency, setPaymentCurrency] = useState(quote.paymentCurrency ?? "THB");
  const [paymentEnteredAmount, setPaymentEnteredAmount] = useState(quote.paymentEnteredAmount ?? quote.paymentAmount ?? 0);
  const conversion = (() => { try { return paymentFields(quote,paymentEnteredAmount,paymentCurrency,paymentChoices); } catch { return undefined; } })();
  const paymentAmount = conversion?.paymentAmount ?? quote.paymentAmount ?? 0;
  const sameCurrency = invoiceCurrency === paymentCurrency;
  const difference = sameCurrency ? paymentEnteredAmount - invoiceEnteredAmount : paymentAmount - invoiceAmount;
  const differenceCurrency = sameCurrency ? invoiceCurrency : "THB";
  const matched = reconciliationMatches({...quote, invoiceAmount, paymentAmount});
  return <Modal title="Correct Reconciliation Amounts" subtitle={`${quote.id} · ${quote.invoiceNumber ?? "No invoice number"}`} onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); if (!conversion || !invoiceExchangeRate) return; onSubmit({invoiceAmount, invoiceEnteredAmount, invoiceCurrency, invoiceExchangeRate, ...conversion, note:String(data.get("note") || "")}); }}>
    <div className="form-grid"><label className="field"><span>Invoice amount ({invoiceCurrency}) *</span><input type="number" min="0" step="0.01" value={invoiceEnteredAmount} onChange={(event) => setInvoiceEnteredAmount(Number(event.target.value))} required/></label><label className="field"><span>Customer payment amount ({paymentCurrency}) *</span><input type="number" min="0" step="0.01" value={paymentEnteredAmount} onChange={(event) => setPaymentEnteredAmount(Number(event.target.value))} required/></label><label className="field"><span>Payment currency *</span><select value={paymentCurrency} onChange={(event)=>setPaymentCurrency(event.target.value)}>{paymentChoices.map(currency=><option key={currency}>{currency}</option>)}</select></label><p className="field-hint field-wide">Invoice THB equivalent: {money(invoiceAmount)} · 1 {invoiceCurrency} = {invoiceExchangeRate || "–"} THB. Payment THB equivalent: {money(paymentAmount)} · 1 {paymentCurrency} = {conversion?.paymentExchangeRate ?? "–"} THB.</p></div>
    <div className="reconciliation-difference"><span>Payment minus invoice amount</span><strong>{currencyMoney(difference,differenceCurrency)}</strong><small>{matched ? "Invoice and payment match the final quotation." : "Check the invoice, payment evidence and quotation amounts."}</small></div>
    <label className="field field-wide"><span>Correction reason *</span><textarea name="note" rows={3} defaultValue={quote.reconciliationNote ?? ""} placeholder="Example: payment amount was entered incorrectly" required/></label>
    <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={!conversion}>Review Correction</button></div>
  </form></Modal>;
}

function ReconciliationView({ quotes, role, onEdit }: { quotes: QuoteItem[]; role: UserRole; onEdit: (quote: QuoteItem) => void }) {
  const [status, setStatus] = useState("All");
  const [search, setSearch] = useState("");
  if (!["Admin","FA"].includes(role)) return <EmptyState title="Restricted report" detail="FA Reconciliation is available to Admin and FA only."/>;
  const eligible = quotes.filter((quote) => quote.paymentStatus === "Verified");
  const filtered = eligible.filter((quote) => (status === "All" || quote.reconciliationStatus === status) && `${quote.id} ${quote.customer} ${quote.invoiceNumber ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const rows: ExportRow[] = filtered.map((quote) => ({"Quotation No.":quote.id,"Invoice No.":quote.invoiceNumber ?? "","Customer":quote.customer,"Quotation Amount":quote.value,"Invoice Amount":quote.invoiceAmount ?? 0,"Invoice Amount Currency":"THB","Entered Invoice Amount":quote.invoiceEnteredAmount ?? quote.invoiceAmount ?? 0,"Invoice Currency":quote.invoiceCurrency ?? "THB","Invoice Fixed Rate":quote.invoiceExchangeRate ?? 1,"Customer Payment":quote.paymentAmount ?? 0,"Customer Payment Entered Amount":quote.paymentEnteredAmount ?? quote.paymentAmount ?? 0,"Customer Payment Currency":quote.paymentCurrency ?? "THB","Customer Payment FX Rate":quote.paymentExchangeRate ?? 1,"Difference":reconciliationDifference(quote),"Payment Date":quote.paymentDate ?? "","Payment Method":quote.paymentMethod ?? "","Invoice File":quote.invoiceFile ?? "","Payment Slip":quote.paymentSlip ?? "","FA Status":quote.paymentStatus ?? "Pending","Reconciliation":quote.reconciliationStatus ?? "Awaiting Invoice","Correction Note":quote.reconciliationNote ?? "","Corrected By":quote.reconciliationUpdatedBy ?? "","Corrected At":quote.reconciliationUpdatedAt ?? "","Supplier Requested Amount":quote.supplierRequestedAmount ?? 0,"Supplier Funding Route":quote.supplierFundingRoute ?? "","FA Funding Amount":quote.supplierFundingAmount ?? quote.supplierPaymentAmount ?? 0,"Supplier Payment Method":quote.supplierPaymentMethod ?? "Pending","Supplier Payment Amount":quote.supplierPaymentAmount ?? 0,"Verified By":quote.faVerifiedBy ?? "","Verified Date":quote.faVerifiedAt ?? ""}));
  const reconciled = eligible.filter((quote) => quote.reconciliationStatus === "Reconciled").length;
  const differences = eligible.filter((quote) => quote.reconciliationStatus === "Amount Difference").length;
  return <><ModuleHeader eyebrow="FA operations" title="FA Reconciliation" description="Shows verified payments in the original currency and THB equivalent. Use Edit Amounts to correct an entry and record the reason." action={<ExportButtons rows={rows} name="RNP_FA_Reconciliation"/>}/><div className="mini-stats"><div><span>Completed Payments</span><strong>{eligible.length}</strong></div><div><span>Reconciled</span><strong>{reconciled}</strong></div><div><span>Amount Difference</span><strong>{differences}</strong></div><div><span>Total Paid</span><strong>{money(eligible.reduce((sum, quote) => sum + (quote.paymentAmount ?? 0), 0))}</strong></div></div><div className="table-card"><div className="table-tools"><div className="segmented">{["All","Reconciled","Amount Difference"].map((item) => <button key={item} className={status === item ? "active" : ""} onClick={() => setStatus(item)}>{item}</button>)}</div><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search quotation, invoice or customer"/></div>{filtered.length ? <div className="table-scroll"><table className="data-table reconciliation-table"><thead><tr><th>Quotation No.</th><th>Invoice No.</th><th>Customer</th><th>Quotation Amount</th><th>Invoice Amount</th><th>Customer Payment</th><th>Difference</th><th>Reconciliation</th><th>Last Correction</th><th></th></tr></thead><tbody>{filtered.map((quote) => { const displayedDifference=paymentDisplayDifference(quote); const invoiceCurrency=quote.invoiceEnteredAmount != null ? quote.invoiceCurrency ?? "THB" : "THB"; const paymentCurrency=quote.paymentEnteredAmount != null ? quote.paymentCurrency ?? "THB" : "THB"; return <tr key={quote.id}><td><strong className="id-link">{quote.id}</strong></td><td>{quote.invoiceNumber ?? "–"}</td><td><strong>{quote.customer}</strong><small>{quote.paymentDate ? `Paid ${displayDate(quote.paymentDate)}` : "Payment date unavailable"}</small></td><td>{money(quote.value)}</td><td><strong>{currencyMoney(quote.invoiceEnteredAmount ?? quote.invoiceAmount ?? quote.value,invoiceCurrency)}</strong><small>THB equivalent {money(quote.invoiceAmount ?? quote.value)}{quote.invoiceEnteredAmount != null && quote.invoiceCurrency && quote.invoiceCurrency !== "THB" && quote.invoiceExchangeRate ? ` · 1 ${quote.invoiceCurrency} = ${quote.invoiceExchangeRate} THB` : ""}</small></td><td><strong>{currencyMoney(quote.paymentEnteredAmount ?? quote.paymentAmount ?? 0,paymentCurrency)}</strong><small>THB equivalent {money(quote.paymentAmount ?? 0)}{quote.paymentCurrency && quote.paymentCurrency !== "THB" && quote.paymentExchangeRate ? ` · 1 ${quote.paymentCurrency} = ${quote.paymentExchangeRate} THB` : ""}</small></td><td className={Math.abs(displayedDifference.amount) < .01 ? "" : "difference-value"}>{currencyMoney(displayedDifference.amount,displayedDifference.currency)}</td><td><Status>{quote.reconciliationStatus ?? "Awaiting Invoice"}</Status></td><td>{quote.reconciliationUpdatedBy ? <><strong>{quote.reconciliationUpdatedBy}</strong><small>{quote.reconciliationUpdatedAt ? displayDate(quote.reconciliationUpdatedAt.slice(0,10)) : ""} · {quote.reconciliationNote}</small></> : "–"}</td><td><button className="row-action" onClick={() => onEdit(quote)}>Edit Amounts</button></td></tr>; })}</tbody></table></div> : <EmptyState title="No completed payments" detail="Records appear after FA verifies the customer payment."/>}</div></>;
}

function DocumentArchiveView({ quotes, role, onPreview, onInvoice, onReceipt }: { quotes: QuoteItem[]; role: UserRole; onPreview:(quote:QuoteItem)=>void; onInvoice:(quote:QuoteItem)=>void; onReceipt:(quote:QuoteItem)=>void }) {
  const [search, setSearch] = useState("");
  if (!["Admin","KAM","FA"].includes(role)) return <EmptyState title="Restricted documents" detail="Only Admin, KAM and FA can access invoices and payment evidence."/>;
  const records = quotes.filter((quote) => !["Draft","Pending Head KAM"].includes(quote.status) || quote.invoiceFileKey || quote.paymentSlipKey || quote.generatedInvoice || quote.supplierDocuments?.length || quote.supplierRequestedAmount != null || quote.supplierFundingAmount != null || quote.supplierPaymentAmount != null).filter((quote) => [quote.id,quote.customer,quote.invoiceNumber ?? "",quote.invoiceFile ?? "",quote.paymentSlip ?? "",quote.faTransferSlip ?? "",quote.supplierFundingRoute ?? "",String(quote.supplierRequestedAmount ?? ""),String(quote.supplierFundingAmount ?? quote.supplierPaymentAmount ?? ""),quote.supplierPaymentMethod ?? "",String(quote.supplierPaymentAmount ?? ""),...(quote.supplierDocuments ?? []).map((item)=>item.fileName),...(quote.supplierPaymentSlips ?? []).map((item)=>item.fileName)].join(" ").toLowerCase().includes(search.toLowerCase()));
  return <><ModuleHeader eyebrow="Permanent records" title="Document Archive" description="Download invoices and payment evidence at any time, including after the related task is completed."/>
    <div className="mini-stats"><div><span>Quotations with Documents</span><strong>{records.length}</strong></div><div><span>Invoices</span><strong>{records.filter((quote) => quote.invoiceFileKey || quote.generatedInvoice).length}</strong></div><div><span>Payment Slips</span><strong>{records.filter((quote) => quote.paymentSlipKey || quote.faTransferSlipKey).length}</strong></div><div><span>Verified Payments</span><strong>{records.filter((quote) => quote.paymentStatus === "Verified").length}</strong></div><div><span>Supplier Payments</span><strong>{records.filter((quote) => quote.supplierFundingAmount != null || quote.supplierPaymentAmount != null).length}</strong></div><div><span>FA Supplier Funding Total</span><strong>{money(records.reduce((sum, quote) => sum + (quote.supplierFundingAmount ?? quote.supplierPaymentAmount ?? 0), 0))}</strong></div></div>
    <div className="table-card"><div className="table-tools"><div><strong>Historical documents</strong><small className="archive-note">Tasks disappear when completed; uploaded files remain here.</small></div><input placeholder="Search quotation, customer, amount or supplier document" value={search} onChange={(event) => setSearch(event.target.value)}/></div>{records.length ? <div className="table-scroll"><table className="data-table archive-table"><thead><tr><th>Quotation No.</th><th>Customer</th><th>Invoice No.</th><th>Invoice</th><th>Receipt</th><th>Payment Slip</th><th>Payment</th><th>Payment Date</th><th>Supplier Amount Requested</th><th>FA Funding Amount</th><th>Supplier Documents</th><th>FA / Supplier Payment Evidence</th></tr></thead><tbody>{records.map((quote) => {const supplierPaymentSlips=quote.supplierPaymentSlips ?? (quote.supplierPaymentSlipKey ? [{fileName:quote.supplierPaymentSlip ?? "Supplier Payment Evidence",fileKey:quote.supplierPaymentSlipKey}] : []);return <tr key={quote.id}><td><strong className="id-link">{quote.id}</strong><small>{quote.updated}</small><button className="row-action" onClick={()=>onPreview(quote)}>Quotation PDF</button></td><td><strong>{quote.customer}</strong><small>Issued by {quote.kam}</small></td><td>{quote.invoiceNumber ?? "–"}</td><td>{quote.generatedInvoice ? <button className="row-action" onClick={()=>onInvoice(quote)}>Invoice PDF</button> : quote.invoiceFileKey ? <a className="document-link archive-download" href={`/api/files?key=${encodeURIComponent(quote.invoiceFileKey)}`}>↓ {quote.invoiceFile ?? "Download Invoice"}</a> : "–"}</td><td>{quote.paymentStatus === "Verified" && quote.reconciliationStatus === "Reconciled" ? <button className="row-action" onClick={()=>onReceipt(quote)}>↓ Receipt PDF</button> : "Available after payment reconciliation"}</td><td>{quote.paymentSlipKey ? <a className="document-link archive-download" href={`/api/files?key=${encodeURIComponent(quote.paymentSlipKey)}`}>↓ {quote.paymentSlip ?? "Download Payment Slip"}</a> : "–"}</td><td><Status>{quote.paymentStatus ?? "Not received"}</Status></td><td>{quote.paymentDate ? displayDate(quote.paymentDate) : "–"}</td><td>{quote.supplierRequestedAmount != null ? <><strong>{money(quote.supplierRequestedAmount)}</strong><small>From KAM documents</small></> : "–"}</td><td>{quote.supplierFundingAmount != null ? <><strong>{money(quote.supplierFundingAmount)}</strong><small>{quote.supplierFundingRoute ?? "FA funding"}{quote.supplierFundingDate ? " · " + displayDate(quote.supplierFundingDate) : ""}</small></> : quote.supplierPaymentAmount != null ? <><strong>{money(quote.supplierPaymentAmount)}</strong><small>{quote.supplierPaymentMethod ?? "Legacy supplier payment"}</small></> : "–"}</td><td>{quote.supplierDocuments?.length ? <details className="archive-files"><summary>{quote.supplierDocuments.length} file{quote.supplierDocuments.length === 1 ? "" : "s"} · View files</summary><div>{quote.supplierDocuments.map((item)=><a className="document-link archive-download" key={item.fileKey} href={`/api/files?key=${encodeURIComponent(item.fileKey)}`}>↓ {item.fileName}</a>)}</div></details> : "–"}</td><td>{quote.faTransferSlipKey ? <a className="document-link archive-download" href={`/api/files?key=${encodeURIComponent(quote.faTransferSlipKey)}`}>↓ {quote.supplierFundingRoute === "Transfer to KAM" ? "FA transfer to KAM" : "FA supplier payment"} · {quote.faTransferSlip ?? "evidence"}</a> : null}{supplierPaymentSlips.map((item)=><a className="document-link archive-download" key={item.fileKey} href={`/api/files?key=${encodeURIComponent(item.fileKey)}`}>↓ KAM · {item.fileName}</a>)}{!quote.faTransferSlipKey&&!supplierPaymentSlips.length ? "–" : null}</td></tr>;})}</tbody></table></div> : <EmptyState title="No archived documents" detail="Uploaded invoices and payment slips will stay available here after their tasks are completed."/>}</div>
  </>;
}

function RawDataView({ data, role }: { data: AppData; role: UserRole }) {
  const [tab, setTab] = useState("Requests");
  if (!["Admin","FA"].includes(role)) return <EmptyState title="Restricted data" detail="Raw Data is read-only and available to Admin and FA only."/>;
  const tables: Record<string, ExportRow[]> = {
    Requests:data.requests.flatMap((request) => request.items.map((item) => ({"Request ID":request.id,"Customer ID":request.customerId ?? "","Customer":request.customer,"Phone":request.phone,"Email":request.email,"Channel":request.source,"Destination":request.destination,"Product":item.name,"Qty":item.quantity,"Estimated Amount":item.estimatedAmount,"LS Decision":item.reviewStatus ?? "Pending","LS Note":item.lsNote ?? "","Request Status":request.status,"Created":request.createdISO}))),
    Quotations:data.quotes.flatMap((quote) => quote.lines.map((line) => ({"Quotation No.":quote.id,"Revision Of":quote.revisionOf ?? "","Request ID":quote.requestId,"Customer":quote.customer,"Status":quote.status,"Category":line.category,"Description":line.name,"Qty":line.qty,"Unit":line.unit,"Unit Price":line.unitPrice,"Discount":line.discount,"VAT":line.tax,"Line Total":lineTotal(line),"Order Discount Type":quote.orderDiscountType ?? "none","Order Discount Value":quote.orderDiscountValue ?? 0,"Quotation Total":quote.value,"KAM":quote.kam,"Issue Date":quote.updatedISO}))),
    "Invoice & Payment":data.quotes.filter((quote) => quote.generatedInvoice || quote.invoiceFile || quote.paymentSlip || quote.supplierDocuments?.length || quote.supplierRequestedAmount != null || quote.supplierFundingAmount != null).map((quote) => ({"Quotation No.":quote.id,"Customer":quote.customer,"Invoice No.":quote.invoiceNumber ?? "","Invoice Amount":quote.invoiceAmount ?? 0,"Invoice Amount Currency":"THB","Entered Invoice Amount":quote.invoiceEnteredAmount ?? quote.invoiceAmount ?? 0,"Invoice Currency":quote.invoiceCurrency ?? "THB","Invoice Fixed Rate":quote.invoiceExchangeRate ?? 1,"Invoice File":quote.invoiceFile ?? "","Payment Amount":quote.paymentAmount ?? 0,"Payment Date":quote.paymentDate ?? "","Payment Method":quote.paymentMethod ?? "","Payment Slip":quote.paymentSlip ?? "","Payment Status":quote.paymentStatus ?? "","Reconciliation":quote.reconciliationStatus ?? "","Correction Note":quote.reconciliationNote ?? "","Corrected By":quote.reconciliationUpdatedBy ?? "","Corrected At":quote.reconciliationUpdatedAt ?? "","Supplier Requested Amount":quote.supplierRequestedAmount ?? 0,"Supplier Funding Route":quote.supplierFundingRoute ?? "","FA Funding Amount":quote.supplierFundingAmount ?? quote.supplierPaymentAmount ?? 0,"Supplier Payment Method":quote.supplierPaymentMethod ?? "","Supplier Payment Amount":quote.supplierPaymentAmount ?? 0,"FA Transfer Evidence":quote.faTransferSlip ?? "","FA Verified By":quote.faVerifiedBy ?? "","FA Verified At":quote.faVerifiedAt ?? ""})),
    Warehouse:data.warehouse.map((item) => ({"Warehouse ID":item.id,"Quotation No.":item.quoteId ?? "","Customer":item.customer,"Item":item.item,"Qty":item.quantity ?? 1,"Destination":item.destination,"Received":item.arrivedISO,"Days in Storage":item.status==="Shipped" && !item.shippedAt ? "" : item.arrivedISO ? daysInStorage(item.arrivedISO,item.shippedAt?.slice(0,10)) : 0,"Status":item.status,"KAM":item.kam})),
    "Audit Log":data.audit.map((item) => ({"Date/Time":item.createdAt,"Reference":item.ref,"Module":item.entityType,"Action":item.action,"Details":item.details,"User":item.actor,"Role":item.actorRole})),
  };
  const rows = tables[tab];
  return <><ModuleHeader eyebrow="Admin & FA" title="Raw Data" description="Read-only operational records for audit and downstream analysis." action={<ExportButtons rows={rows} name={`RNP_Raw_${tab.replaceAll(" ","_")}`}/>}/><div className="task-tabs raw-tabs">{Object.keys(tables).map((item) => <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item}<span>{tables[item].length}</span></button>)}</div><div className="table-card">{rows.length ? <div className="table-scroll"><table className="data-table raw-table"><thead><tr>{Object.keys(rows[0]).map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{Object.keys(row).map((key) => <td key={key}>{String(row[key] ?? "")}</td>)}</tr>)}</tbody></table></div> : <EmptyState title={`No ${tab} data`} detail="Records will appear here automatically as the workflow is used."/>}</div></>;
}

function UserManagementView({ role }: { role: UserRole }) {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [editing, setEditing] = useState<UserRecord | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = async () => { setLoading(true); try { const response = await fetch("/api/users", {cache:"no-store"}); const result = await response.json() as {users?:UserRecord[]; error?:string}; if (!response.ok) throw new Error(result.error); setUsers(result.users ?? []); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load users"); } finally { setLoading(false); } };
  useEffect(() => { if (role === "Admin") void load(); }, [role]);
  const save = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); setError(""); const form = event.currentTarget; const body = Object.fromEntries(new FormData(form)); try { const response = await fetch("/api/users", {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)}); const result = await response.json() as {error?:string}; if (!response.ok) throw new Error(result.error); form.reset(); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save user"); } };
  const deleteUser = async (user: UserRecord) => {
    if (!window.confirm(`Delete ${user.name} (${user.email})? This removes workspace access immediately and cannot be undone.`)) return;
    setError("");
    const response = await fetch("/api/users", {method:"DELETE", headers:{"content-type":"application/json"}, body:JSON.stringify({email:user.email})});
    const result = await response.json() as {error?:string};
    if (!response.ok) { setError(result.error ?? "Could not delete user"); return; }
    await load();
  };
  const saveEdit = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();if (!editing || savingEdit) return;
    const fields = new FormData(event.currentTarget);
    setSavingEdit(true);setEditError("");
    try {
      const response = await fetch("/api/users",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({email:editing.email,name:String(fields.get("name") ?? ""),role:String(fields.get("role") ?? "")})});
      const result = await response.json() as {ok?:boolean; error?:string};
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Account edit was not saved.");
      setEditing(null);await load();
    } catch (reason) { setEditError(reason instanceof Error ? reason.message : "Account edit was not saved."); }
    finally { setSavingEdit(false); }
  };
  if (role !== "Admin") return <EmptyState title="Admin only" detail="Only Admin can create accounts and assign roles."/>;
  return <><ModuleHeader eyebrow="Access control" title="User Management" description="Create internal accounts by email and assign one role to control visible menus and data."/><DataExport/><div className="user-layout"><form className="panel user-form" onSubmit={save}><h3>Create or Update Account</h3><p>The user signs in with Google using the same email address. New and updated accounts are Active immediately.</p><div className="form-grid"><label className="field"><span>Full name *</span><input name="name" required/></label><label className="field"><span>Email *</span><input name="email" type="email" required/></label><label className="field"><span>Role *</span><select name="role"><option>Executive</option><option>Marketing</option><option>Sales</option><option>LS</option><option>KAM</option><option>Head KAM</option><option>FA</option><option>OPT</option><option>Admin</option></select></label></div>{error ? <p className="form-error">{error}</p> : null}<div className="modal-actions"><button className="primary-button" type="submit">Save Account</button></div></form><div className="table-card user-list"><div className="table-title"><div><h3>Workspace Accounts</h3><p>Customers are not added here and cannot access the workspace.</p></div></div>{loading ? <div className="empty-panel">Loading accounts…</div> : users.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Access</th><th></th></tr></thead><tbody>{users.map((user) => <tr key={user.email}><td><strong>{user.name}</strong></td><td>{user.email}</td><td><Status>{user.role}</Status></td><td><Status>{user.status}</Status></td><td>{user.role === "Admin" ? "All modules" : user.role === "Executive" || user.role === "Marketing" ? "Dashboard, all Tasks (view only)" : user.role === "FA" ? "Own Tasks, Documents, Reports, Raw Data" : user.role === "OPT" ? "Own Tasks, Warehouse" : user.role === "LS" ? "Requests, own Tasks" : user.role === "Sales" ? "Requests" : user.role === "Head KAM" ? "Requests, Quotations, own Tasks" : "Requests, Quotations, all Tasks, Documents"}</td><td><button className="row-action" onClick={() => {setEditing({...user});setEditError("");}}>Edit</button><button className="row-action danger" onClick={() => void deleteUser(user)}>Delete</button></td></tr>)}</tbody></table></div> : <EmptyState title="No accounts" detail="Create the first internal account."/>}</div></div>{editing ? <Modal title="Edit Workspace Account" subtitle={editing.email} onClose={() => {if (!savingEdit) setEditing(null);}}><form onSubmit={saveEdit}><div className="form-grid"><label className="field"><span>Full name *</span><input name="name" defaultValue={editing.name} required maxLength={120} disabled={savingEdit}/></label><label className="field"><span>Email (read only)</span><input type="email" value={editing.email} readOnly/></label><label className="field"><span>Role *</span><select name="role" defaultValue={editing.role} disabled={savingEdit}>{["Executive","Marketing","Sales","LS","KAM","Head KAM","FA","OPT","Admin"].map(key => <option key={key} value={key}>{key}</option>)}</select></label><label className="field"><span>Status (unchanged)</span><input value={editing.status} readOnly/></label></div>{editError ? <p className="form-error" role="alert">{editError}</p> : null}<div className="modal-actions"><button type="button" className="outline-button" disabled={savingEdit} onClick={() => setEditing(null)}>Cancel</button><button className="primary-button" disabled={savingEdit}>{savingEdit ? "Saving…" : "Save Changes"}</button></div></form></Modal> : null}</>;
}

function PriceMasterView({ versions, setVersions, toast, onActivate }: { versions: PriceVersion[]; setVersions: (updater: (current: PriceVersion[]) => PriceVersion[]) => void; toast: (message: string) => void; onActivate: (version: PriceVersion) => void }) {
  const handleUpload = (file?: File) => {
    if (!file) return;
    const nextId = Math.max(0, ...versions.map((item) => item.id)) + 1;
    setVersions((current) => current.concat({id:nextId, name:`PRICE-BOX-V${nextId}`, uploaded:`${displayDate(todayISO())} · just now`, by:"System Admin", effective:"Pending activation", status:"Draft", rates:`${file.name} · ready for preview`}));
    toast("Price file uploaded. Review the draft before activation.");
  };
  return <><ModuleHeader eyebrow="Admin only" title="Price Master" description="Upload, validate and activate standardized rate files by version."/>
    <div className="price-layout"><div className="panel upload-panel"><div className="upload-icon">XLSX</div><h3>Upload Price Template</h3><p>Use the standardized import template. The system records the file as a new version for review.</p><label className="upload-button"><input type="file" accept=".xlsx" onChange={(event) => handleUpload(event.target.files?.[0])}/>Choose Excel File</label><small>Maximum 10 MB · .xlsx</small></div><div className="panel validation-panel"><h3>Validation Rules</h3><ul><li><span>✓</span> Price and currency are required</li><li><span>✓</span> Duplicate weight ranges are flagged</li><li><span>✓</span> Country and zone must match the master</li><li><span>✓</span> Effective date and version are required</li><li><span>✓</span> Preview is required before activation</li></ul></div></div>
    <div className="table-card version-card"><div className="table-title"><div><h3>Price Versions</h3><p>Existing quotations keep their original rate snapshot.</p></div></div>{versions.length ? <div className="version-list">{[...versions].reverse().map((version) => <article key={version.id}><span className="version-file">XLS</span><div><strong>{version.name}</strong><p>{version.rates}</p></div><div><span>Effective</span><strong>{version.effective}</strong></div><div><span>Uploaded by</span><strong>{version.by}</strong><small>{version.uploaded}</small></div><Status>{version.status}</Status>{version.status === "Draft" ? <button className="row-action" onClick={() => onActivate(version)}>Preview & Activate</button> : <button className="row-action" onClick={() => toast(`${version.name}: ${version.rates}`)}>View</button>}</article>)}</div> : <EmptyState title="No price versions" detail="Upload the standardized Price Master template to create the first version."/>}</div>
  </>;
}

function ExchangeRateMasterView({ rates, currentUserName, onSave }: { rates: ExchangeRateItem[]; currentUserName:string; onSave:(rate:ExchangeRateItem)=>void }) {
  const [effectiveFrom,setEffectiveFrom]=useState(todayISO()); const endDate = new Date(`${effectiveFrom}T00:00:00`); endDate.setDate(endDate.getDate()+14); const effectiveTo=endDate.toISOString().slice(0,10);
  const submit=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const form=event.currentTarget;const data=new FormData(form);onSave({id:Date.now(),currency:String(data.get("currency")||"").toUpperCase(),thbPerUnit:Number(data.get("rate")||0),effectiveFrom,effectiveTo,status:"Active",updatedBy:currentUserName,updatedAt:new Date().toISOString()});form.reset();setEffectiveFrom(todayISO());};
  return <><ModuleHeader eyebrow="Admin only" title="Exchange Rate Master" description="Set RNP fixed exchange rates. KAM quotations use only an active company rate and cannot override it."/><div className="user-layout"><form className="panel user-form" onSubmit={submit}><h3>Add Fixed Rate</h3><p>Each rate is fixed for 15 calendar days. Adding a new rate automatically deactivates the previous rate for that currency.</p><div className="form-grid"><label className="field"><span>Currency *</span><select name="currency" defaultValue="USD">{currencies.filter((item)=>item!=="THB").map((item)=><option key={item}>{item}</option>)}</select></label><label className="field"><span>1 Foreign Currency = THB *</span><input name="rate" type="number" min="0.000001" step="0.000001" required/></label><label className="field"><span>Effective from *</span><input name="effectiveFrom" type="date" value={effectiveFrom} onChange={(event)=>setEffectiveFrom(event.target.value)} required/></label><label className="field"><span>Effective to (15 days)</span><input value={effectiveTo} readOnly/></label></div><div className="modal-actions"><button className="primary-button" type="submit">Save & Activate Rate</button></div></form><div className="panel validation-panel"><h3>Rate Control</h3><ul><li><span>✓</span> Admin controls the fixed selling rate</li><li><span>✓</span> KAM selects currency from a dropdown</li><li><span>✓</span> The quotation stores a rate snapshot</li><li><span>✓</span> Foreign and THB values display both ways</li><li><span>✓</span> Expired rates cannot be used for a new quote</li></ul></div></div><div className="table-card"><div className="table-title"><div><h3>Rate History</h3><p>Historical quotations keep the rate originally applied.</p></div></div>{rates.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Currency</th><th>Foreign → THB</th><th>THB → Foreign</th><th>Effective Period</th><th>Status</th><th>Updated By</th></tr></thead><tbody>{[...rates].sort((a,b)=>b.id-a.id).map((rate)=><tr key={rate.id}><td><strong>{rate.currency}</strong></td><td>1 {rate.currency} = {rate.thbPerUnit.toLocaleString("en-US",{maximumFractionDigits:6})} THB</td><td>1 THB = {(1/rate.thbPerUnit).toLocaleString("en-US",{maximumFractionDigits:8})} {rate.currency}</td><td>{displayDate(rate.effectiveFrom)} – {displayDate(rate.effectiveTo)}</td><td><Status>{rate.status === "Active" && rate.effectiveTo < todayISO() ? "Expired" : rate.status}</Status></td><td>{rate.updatedBy}<small>{new Date(rate.updatedAt).toLocaleString("en-GB")}</small></td></tr>)}</tbody></table></div>:<EmptyState title="No fixed exchange rates" detail="Add the first currency rate before KAM creates a foreign-currency quotation."/>}</div></>;
}

export default function OperationsModule({ active, data:storedData, setData, role, currentUserName, onReturnToTasks, onCommitShipment, onArchiveRequest, onCreateRequest }: { onCreateRequest:(request:RequestItem)=>Promise<void>; onArchiveRequest: (id:string, action:"archive"|"restore") => Promise<void>; active: ActiveModule; data: AppData; setData: React.Dispatch<React.SetStateAction<AppData>>; role: UserRole; currentUserName: string; onReturnToTasks: () => void; onCommitShipment: (warehouseId: string) => Promise<void> }) {
  const shipmentDates=new Map(storedData.audit.filter(e=>e.entityType.toLowerCase()==="warehouse" && e.details.endsWith("→ Shipped")).map(e=>[e.ref,e.createdAt.slice(0,10)]));
  const data={...storedData,warehouse:storedData.warehouse.map(w=>w.status==="Shipped" && !w.shippedAt && shipmentDates.has(w.id)?{...w,shippedAt:shipmentDates.get(w.id)}:w)};
  const [modal, setModal] = useState<ModalName>(null);
  const [selectedQuote, setSelectedQuote] = useState<QuoteItem | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<RequestItem | null>(null);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState<WarehouseItem | null>(null);
  const [selectedTrackingNumbers, setSelectedTrackingNumbers] = useState<string[]>([]);
  const [shipmentOrder, setShipmentOrder] = useState<string | null>(null);
  const [quoteRequestId, setQuoteRequestId] = useState<string | undefined>(undefined);
  const [quoteEditMode, setQuoteEditMode] = useState<"edit" | "revision">("edit");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const toast = (message: string) => { setToastMessage(message); window.setTimeout(() => setToastMessage(""), 2800); };
  const askConfirmation = (config: Confirmation) => setConfirmation(config);
  const finishTask = (message: string) => { setModal(null); setSelectedTask(null); setQuoteRequestId(undefined); onReturnToTasks(); toast(message); };

  useEffect(() => {
    // These roles receive complete collections. A filtered snapshot cannot prove a task is missing.
    if (!["Admin","KAM"].includes(role)) return;
    setData((current) => {
      const recoveredWarehouse = ["Admin","KAM"].includes(role)
        ? recoverMissingReceiveItems(current.quotes, current.requests, current.tasks, current.warehouse)
        : current.warehouse;
      const missingReviewRequests = current.requests.filter((request) =>
        !request.deletedAt && request.status === "Pending LS Review" &&
        !current.tasks.some((task) => task.role === "LS" && (task.type === "review_request" || !task.type) && (task.requestId ?? task.ref) === request.id)
      );
      const missingRequests = current.requests.filter((request) =>
        !request.deletedAt && ["LS Confirmed", "Partially LS Approved"].includes(request.status) &&
        request.items.some((item) => isItemApproved(request, item)) &&
        !current.quotes.some((quote) => quote.requestId === request.id) &&
        !current.tasks.some((task) => task.type === "create_quote" && task.ref === request.id)
      );
      const supersededQuoteTaskTypes = ["approve_quote", "send_quote", "confirm_customer"];
      const supersededQuoteTaskIds = new Set(current.tasks.filter((task) => {
        if (!supersededQuoteTaskTypes.includes(task.type ?? "")) return false;
        const quote = current.quotes.find((item) => item.id === (task.quoteId ?? task.ref));
        return Boolean(quote && !isLatestQuoteRevision(quote, current.quotes));
      }).map((task) => task.id));
      const currentQuoteTasks = current.tasks.filter((task) => !supersededQuoteTaskIds.has(task.id));
      const missingQuoteActions = current.quotes.filter((quote) =>
        isLatestQuoteRevision(quote, current.quotes) &&
        ["Approved", "Sent to Customer"].includes(quote.status) &&
        !currentQuoteTasks.some((task) => (task.quoteId ?? task.ref) === quote.id)
      );
      const missingShipActions = recoveredWarehouse.filter((item) =>
        item.status === "In Warehouse" &&
        !current.tasks.some((task) => task.type === "warehouse_ship" && task.warehouseId === item.id)
      );
      if (!missingReviewRequests.length && !missingRequests.length && !missingQuoteActions.length && !missingShipActions.length && !supersededQuoteTaskIds.size && recoveredWarehouse === current.warehouse) return current;
      const now = Date.now();
      const reviewTasks: TaskItem[] = missingReviewRequests.map((request, index) => ({id:now + index, role:"LS", title:`Review ${request.items.length} items for ${request.destination}`, ref:request.id, requestId:request.id, owner:"LS Queue", age:"just now", priority:"Normal", type:"review_request"}));
      const requestTasks: TaskItem[] = missingRequests.map((request, index) => ({id:now + missingReviewRequests.length + index, role:"KAM", title:`Create quotation for ${request.customer}`, ref:request.id, requestId:request.id, owner:"KAM Queue", age:"just now", priority:"Normal", type:"create_quote"}));
      const quoteTasks: TaskItem[] = missingQuoteActions.map((quote, index) => ({id:now + missingReviewRequests.length + missingRequests.length + index, role:"KAM", title:quote.status === "Approved" ? `Send quotation ${quote.id} to customer` : `Follow up customer confirmation for ${quote.id}`, ref:quote.id, quoteId:quote.id, owner:quote.kam || "KAM Queue", age:"just now", priority:quote.status === "Approved" ? "Urgent" : "Normal", type:quote.status === "Approved" ? "send_quote" : "confirm_customer"}));
      const shipTasks: TaskItem[] = missingShipActions.map((item, index) => ({id:now + missingReviewRequests.length + missingRequests.length + missingQuoteActions.length + index, role:"OPT", title:`Mark as shipped: ${item.item}`, ref:item.id, owner:"OPT Queue", age:"just now", priority:"Normal", type:"warehouse_ship", quoteId:item.quoteId, warehouseId:item.id}));
      return {...current, warehouse:recoveredWarehouse, tasks:[...reviewTasks, ...requestTasks, ...quoteTasks, ...shipTasks, ...currentQuoteTasks]};
    });
  }, [data.requests, data.quotes, data.tasks, data.warehouse, role, setData]);

  const saveRequestReview = (items: RequestProduct[]) => {
    if (!selectedRequest) return;
    const effectiveItems = items.map((item) => {
      const saved = selectedRequest.items.find((row) => row.id === item.id);
      const lockedDecision = ["Approved","Rejected"].includes(saved?.reviewStatus ?? "") || (!saved?.reviewStatus && selectedRequest.status === "LS Confirmed");
      if (lockedDecision) return {...item, reviewStatus:(saved?.reviewStatus ?? "Approved") as RequestProduct["reviewStatus"], lsNote:saved?.lsNote ?? item.lsNote, reviewHistory:saved?.reviewHistory};
      if (item.reviewStatus && item.reviewStatus !== "Pending" && item.reviewStatus !== saved?.reviewStatus) return {...item, reviewHistory:[...(saved?.reviewHistory ?? []), {action:"LS decision saved", decision:item.reviewStatus, note:item.lsNote ?? "", by:currentUserName, at:new Date().toISOString()}]};
      return item;
    });
    const approved = effectiveItems.filter((item) => item.reviewStatus === "Approved").length;
    const pending = effectiveItems.filter((item) => !item.reviewStatus || item.reviewStatus === "Pending").length;
    const status = deriveRequestStatus(effectiveItems);
    setData((current) => {
      const withoutReviewTasks = pending ? current.tasks : current.tasks.filter((task) => !(task.role === "LS" && task.ref === selectedRequest.id));
      const readyForQuote = ["LS Confirmed", "Partially LS Approved"].includes(status) && approved > 0;
      const withoutOldQuoteTask = withoutReviewTasks.filter((task) => !(task.type === "create_quote" && task.ref === selectedRequest.id));
      const quoteTask: TaskItem = {id:Date.now(), role:"KAM", title:`Create quotation for ${selectedRequest.customer}`, ref:selectedRequest.id, requestId:selectedRequest.id, owner:"KAM Queue", age:"just now", priority:"Normal", type:"create_quote"};
      return {...current, requests:current.requests.map((request) => request.id === selectedRequest.id ? {...request, status, items:effectiveItems} : request), tasks:readyForQuote ? [quoteTask, ...withoutOldQuoteTask] : withoutOldQuoteTask};
    });
    setSelectedRequest((current) => current ? {...current, status, items:effectiveItems} : current);
    finishTask(["LS Confirmed", "Partially LS Approved"].includes(status) && approved > 0 ? `LS review saved. KAM quotation task created for ${approved} approved item(s).` : `LS review saved: ${approved} of ${effectiveItems.length} item(s) approved.`);
  };

  const requestItemReReview = (item: RequestProduct) => {
    if (!selectedRequest) return;
    const reason = window.prompt(`Reason for re-reviewing “${item.name}”:`)?.trim();
    if (!reason) return;
    askConfirmation({title:"Request Item Re-review", message:`Reopen “${item.name}” for LS review? The previous ${item.reviewStatus} decision will remain in history.`, confirmLabel:"Yes, reopen item", onConfirm:() => {
      const reopened = {...item, reviewStatus:"Pending" as const, lsNote:reason, reviewHistory:[...(item.reviewHistory ?? []), {action:"Re-review requested", decision:item.reviewStatus, note:reason, by:currentUserName, at:new Date().toISOString()}]};
      setData((current) => {
        const requests = current.requests.map((request) => request.id === selectedRequest.id ? {...request, items:request.items.map((row) => row.id === item.id ? reopened : row), status:"Pending LS Review"} : request);
        const tasks = current.tasks.some((task) => task.type === "review_request" && task.ref === selectedRequest.id) ? current.tasks : [{id:Date.now(), role:"LS", title:`Re-review item: ${item.name}`, ref:selectedRequest.id, requestId:selectedRequest.id, owner:"LS Queue", age:"just now", priority:"Urgent" as const, type:"review_request" as const}, ...current.tasks];
        return {...current, requests, tasks};
      });
      setSelectedRequest((current) => current ? {...current, status:"Pending LS Review", items:current.items.map((row) => row.id === item.id ? reopened : row)} : current);
      setConfirmation(null);
      toast("Item reopened and assigned to LS. Previous decision kept in history.");
    }});
  };

  const saveEditedRequest = (updated: RequestItem) => {
    const reviewCount = updated.items.filter((item) => !item.reviewStatus || item.reviewStatus === "Pending" || item.reviewStatus === "Need More Info").length;
    setData((current) => {
      const unrelatedTasks = current.tasks.filter((task) => !(task.role === "LS" && task.ref === updated.id) && !(reviewCount > 0 && task.type === "create_quote" && task.ref === updated.id));
      const reviewTask: TaskItem = {id:Date.now(), role:"LS", title:`Re-review ${reviewCount} edited item(s) for ${updated.destination}`, ref:updated.id, requestId:updated.id, owner:"LS Queue", age:"just now", priority:"Urgent", type:"review_request"};
      return {...current, requests:current.requests.map((request) => request.id === updated.id ? updated : request), tasks:reviewCount ? [reviewTask, ...unrelatedTasks] : unrelatedTasks};
    });
    setSelectedRequest(updated);
    setModal(null);
    toast(reviewCount ? "Request updated and returned to LS for item review." : "Request details updated. Existing LS decisions were preserved.");
  };

  const quoteAction = (id: string, action: string) => {
    const nextStatus = action === "submit" ? "Pending Head KAM" : action === "approve" ? "Approved" : action === "send" ? "Sent to Customer" : "Customer Accepted";
    setData((current) => {
      const quote = current.quotes.find((item) => item.id === id);
      const withoutRelatedTask = current.tasks.filter((task) => task.ref !== id);
      const nextTask: TaskItem | null = action === "accept" && quote
        ? {id:Date.now(), role:"FA", title:"Issue invoice in the accounting system", ref:id, owner:"FA Queue", age:"just now", priority:"Urgent", type:"issue_invoice", quoteId:id}
        : action === "submit"
          ? {id:Date.now(), role:"Head KAM", title:`Approve quotation ${id}`, ref:id, owner:"Head KAM", age:"just now", priority:"Normal", type:"approve_quote", quoteId:id}
          : action === "approve" && quote
            ? {id:Date.now(), role:"KAM", title:`Send quotation ${id} to customer`, ref:id, owner:quote.kam || "KAM Queue", age:"just now", priority:"Urgent", type:"send_quote", quoteId:id}
            : action === "send" && quote
              ? {id:Date.now(), role:"KAM", title:`Follow up customer confirmation for ${id}`, ref:id, owner:quote.kam || "KAM Queue", age:"just now", priority:"Normal", type:"confirm_customer", quoteId:id}
              : null;
      const tasks = nextTask ? [nextTask, ...withoutRelatedTask] : withoutRelatedTask;
      return {...current, quotes:current.quotes.map((item) => item.id === id ? {...item, status:nextStatus} : item), tasks};
    });
    setSelectedQuote((current) => current?.id === id ? {...current, status:nextStatus} : current);
    finishTask(action === "approve" ? "Quotation approved. A KAM task to send it to the customer was created." : action === "send" ? "Quotation marked as sent. A KAM customer-confirmation task was created." : action === "accept" ? "Customer accepted. An FA invoice task was created." : `Quotation updated to ${nextStatus}.`);
  };

  const recordCustomerAcceptance = (quote: QuoteItem, details: { outcome:"Confirmed"|"Not Confirmed"; channel: string; confirmedAt: string; note: string; reason:string }) => {
    if (details.outcome === "Not Confirmed") {
      const closedAt = new Date().toISOString();
      const closeNote = `${details.reason}${details.note ? ` · ${details.note}` : ""}`;
      const closedDate = todayISO();
      setData((current) => ({...current, quotes:current.quotes.map((item) => item.id === quote.id ? {...item, status:"Closed - Not Confirmed", fulfilmentStatus:"Order Closed", customerConfirmationNote:closeNote, orderClosureReason:details.reason, orderClosureDetails:details.note || undefined, orderClosedAt:closedAt, orderClosedBy:currentUserName, updatedISO:closedDate, updated:`${displayDate(closedDate)} · just now`} : item), tasks:current.tasks.filter((task) => task.ref !== quote.id && task.quoteId !== quote.id)}));
      setSelectedQuote((current) => current?.id === quote.id ? {...current, status:"Closed - Not Confirmed", fulfilmentStatus:"Order Closed", customerConfirmationNote:closeNote, orderClosureReason:details.reason, orderClosureDetails:details.note || undefined, orderClosedAt:closedAt, orderClosedBy:currentUserName, updatedISO:closedDate, updated:`${displayDate(closedDate)} · just now`} : current);
      finishTask(`Order closed: ${details.reason}. No further task was created.`);
      return;
    }
    setData((current) => {
      const saved = current.quotes.find(item=>item.id===quote.id)!;
      if(saved.customerConfirmedAt && (saved.generatedInvoice || saved.invoiceNumber || saved.invoiceFileKey)) return current;
      const generated = generateInvoice(saved,current.requests.find(item=>item.id===saved.requestId),new Date().toISOString());
      const faTask: TaskItem = generated.generatedInvoice ? invoiceTask(generated,generated.generatedInvoice.sentAt ? "record_payment" : generated.generatedInvoice.approvedAt ? "send_invoice" : "approve_invoice",Date.now()) : {id:Date.now(), role:"FA" as const, title:"Issue invoice in the accounting system", ref:quote.id, owner:"FA Queue", age:"just now", priority:"Urgent", type:"issue_invoice" as const, quoteId:quote.id};
      return {...current, quotes:current.quotes.map((item) => item.id === quote.id ? {...generated, status:"Customer Accepted", fulfilmentStatus:generated.generatedInvoice?.sentAt ? "Invoice Sent" : generated.generatedInvoice?.approvedAt ? "Invoice Approved" : "Awaiting Invoice", customerConfirmedAt:details.confirmedAt.replace("T"," "), customerConfirmationChannel:details.channel, customerConfirmationNote:details.note, customerConfirmedBy:currentUserName} : item), tasks:[faTask, ...current.tasks.filter((task) => task.ref !== quote.id)], warehouse:current.warehouse.filter((item) => item.quoteId !== quote.id)};
    });
    setSelectedQuote((current) => current?.id === quote.id ? {...current, status:"Customer Accepted", fulfilmentStatus:"Awaiting Invoice", customerConfirmedAt:details.confirmedAt.replace("T"," "), customerConfirmationChannel:details.channel, customerConfirmationNote:details.note, customerConfirmedBy:currentUserName} : current);
    finishTask("Customer confirmation recorded. Only the FA invoice task is open now.");
  };

  const reopenClosedOrder = (quote: QuoteItem) => {
    const wasUnpaid = quote.status === "Closed - Not Paid";
    const reopenedStatus = wasUnpaid ? "Customer Accepted" : "Sent to Customer";
    const reopenedFulfilment = wasUnpaid ? "Invoice Sent" : "Quotation Sent";
    const reopenedTask: TaskItem = wasUnpaid
      ? {id:Date.now(), role:"KAM", title:"Record customer payment", ref:quote.id, owner:quote.kam || "KAM Queue", age:"just now", priority:"Normal", type:"record_payment", quoteId:quote.id}
      : {id:Date.now(), role:"KAM", title:`Follow up customer confirmation for ${quote.id}`, ref:quote.id, owner:quote.kam || "KAM Queue", age:"just now", priority:"Normal", type:"confirm_customer", quoteId:quote.id};
    const patch: Partial<QuoteItem> = {status:reopenedStatus, fulfilmentStatus:reopenedFulfilment, orderClosedAt:undefined, orderClosedBy:undefined, orderClosureReason:undefined, orderClosureDetails:undefined};
    if (wasUnpaid) Object.assign(patch, {paymentStatus:"Pending Customer Payment", customerPaymentOutcome:undefined, reconciliationStatus:"Awaiting Customer Payment"});
    setData((current) => ({...current, quotes:current.quotes.map((item) => item.id === quote.id ? {...item, ...patch} : item), tasks:[reopenedTask, ...current.tasks.filter((task) => task.ref !== quote.id && task.quoteId !== quote.id)]}));
    setSelectedQuote((current) => current?.id === quote.id ? {...current, ...patch} : current);
    finishTask(`Order reopened within the quotation validity period. ${reopenedTask.title} is now assigned to KAM.`);
  };

  const runTask = (task: TaskItem, details: Partial<TaskFileDetails & { supplierPaymentMethod: string; supplierPaymentAmount: number; supplierRequestedAmount:number; supplierFundingRoute:"Direct to Supplier"|"Transfer to KAM"; supplierFundingDate:string; supplierFundingNote:string; warehouseNote:string; supplierSlipName:string; supplierSlipKey:string; supplierDocuments:SupplierDocument[]; supplierPaymentSlips:SupplierDocument[] }> = {}) => {
    const invoiceQuote = data.quotes.find(q=>q.id===(task.quoteId??task.ref));
    if (task.type === "approve_invoice" || (task.type === "send_invoice" && invoiceQuote?.generatedInvoice)) {
      setData(current=>advanceInvoice(current,task,role,currentUserName,new Date().toISOString()));
      finishTask(task.type === "approve_invoice" ? "Invoice approved. Assigned to KAM to send." : "Invoice marked as sent. Customer payment task created."); return;
    }
    if (task.type === "warehouse_ship" && task.warehouseId) return onCommitShipment(task.warehouseId).then(() => finishTask(`Shipment saved: ${task.ref}`));
    const quoteId = task.quoteId ?? task.ref;
    const supplierPaymentRecord = task.type === "purchase_goods" ? recordSupplierPayment(
      data.quotes.find((item) => item.id === quoteId),
      {
        method: details.supplierPaymentMethod ?? "FA Paid Supplier Directly",
        amount: details.supplierPaymentAmount ?? 0,
        supplierPaymentSlips: details.supplierPaymentSlips ?? [],
      },
    ) : undefined;
    setData((current) => {
      const remainingTasks = current.tasks.filter((item) => item.id !== task.id);
      let nextTasks = remainingTasks;
      let quotes = current.quotes;
      let warehouse = current.warehouse;
      const updateQuote = (patch: Partial<QuoteItem>) => { quotes = quotes.map((item) => item.id === quoteId ? {...item, ...patch} : item); };
      if (task.type === "issue_invoice") {
        updateQuote({...(details.fileName ? {invoiceFile:details.fileName, invoiceFileKey:details.fileKey, invoiceNumber:details.invoiceNumber, invoiceAmount:details.invoiceAmount, invoiceEnteredAmount:details.invoiceEnteredAmount, invoiceCurrency:details.invoiceCurrency, invoiceExchangeRate:details.invoiceExchangeRate} : {}), fulfilmentStatus:"Invoice Approved", reconciliationStatus:"Awaiting Customer Payment"});
        nextTasks = [{id:Date.now(), role:"KAM", title:"Send invoice to customer", ref:quoteId, owner:quotes.find((item) => item.id === quoteId)?.kam ?? "KAM Queue", age:"just now", priority:"Urgent", type:"send_invoice", quoteId}, ...remainingTasks];
      } else if (task.type === "send_invoice") {
        updateQuote({fulfilmentStatus:"Invoice Sent"});
        nextTasks = [{id:Date.now(), role:"KAM", title:"Record customer payment", ref:quoteId, owner:quotes.find((item) => item.id === quoteId)?.kam ?? "KAM Queue", age:"just now", priority:"Normal", type:"record_payment", quoteId}, ...remainingTasks];
      } else if (task.type === "record_payment") {
        if (details.paymentOutcome === "Not Paid") {
          const closedAt = new Date().toISOString();
          const closedDate = todayISO();
          updateQuote({paymentStatus:"Not Paid", customerPaymentOutcome:"Not Paid", customerNonPaymentReason:details.nonPaymentReason, orderClosureReason:details.orderClosureReason ?? details.nonPaymentReason, orderClosureDetails:details.orderClosureDetails, fulfilmentStatus:"Order Closed", status:"Closed - Not Paid", reconciliationStatus:"Closed - Not Paid", orderClosedAt:closedAt, orderClosedBy:currentUserName, updatedISO:closedDate, updated:`${displayDate(closedDate)} · just now`});
          nextTasks = remainingTasks.filter((item) => item.ref !== quoteId && item.quoteId !== quoteId);
        } else {
          updateQuote({paymentSlip:details.fileName, paymentSlipKey:details.fileKey, paymentAmount:details.paymentAmount, paymentEnteredAmount:details.paymentEnteredAmount, paymentCurrency:details.paymentCurrency, paymentExchangeRate:details.paymentExchangeRate, paymentDate:details.paymentDate, paymentMethod:details.paymentMethod, paymentStatus:"Pending FA Verification", customerPaymentOutcome:"Paid", fulfilmentStatus:"Payment Submitted", reconciliationStatus:"Pending FA Verification"});
          nextTasks = [{id:Date.now(), role:"FA", title:"Verify customer payment", ref:quoteId, owner:"FA Queue", age:"just now", priority:"Urgent", type:"verify_payment", quoteId}, ...remainingTasks];
        }
      } else if (task.type === "verify_payment") {
        const quote = quotes.find((item) => item.id === quoteId);
        updateQuote({paymentStatus:"Verified", fulfilmentStatus:"Payment Verified", faVerifiedBy:currentUserName, faVerifiedAt:new Date().toISOString(), reconciliationStatus:quote && reconciliationMatches(quote) ? "Reconciled" : "Amount Difference"});
        nextTasks = [supplierDocumentsTask(quoteId, quote?.kam ?? "KAM Queue", Date.now()), ...remainingTasks];
      } else if (task.type === "submit_supplier_documents") {
        const updated = submitSupplierDocuments(quotes, current.tasks, task.id, details.supplierDocuments ?? [], details.supplierRequestedAmount ?? 0, Date.now());
        quotes = updated.quotes;
        nextTasks = updated.tasks;
      } else if (task.type === "release_supplier_funds") {
        const updated = releaseSupplierFundsToOPT(quotes, current.tasks, current.requests, warehouse, task.id, {
          route:details.supplierFundingRoute ?? "Direct to Supplier",
          amount:details.supplierPaymentAmount ?? 0,
          date:details.supplierFundingDate ?? todayISO(),
          note:details.supplierFundingNote ?? "",
          fileName:details.fileName,
          fileKey:details.fileKey,
        }, Date.now());
        quotes = updated.quotes;
        nextTasks = updated.tasks;
        warehouse = updated.warehouse;
      } else if (task.type === "purchase_goods") {
        const quote = quotes.find((item) => item.id === quoteId);
        const request = current.requests.find((item) => item.id === quote?.requestId);
        const expectedItems: WarehouseItem[] = (quote?.lines ?? []).filter((line) => line.category === "Goods").map((line, index) => ({id:`WH-EXP-${quoteId.replace(/[^A-Z0-9]/gi, "").slice(-8)}-${String(index + 1).padStart(2,"0")}`, customer:quote?.customer ?? "–", item:line.name || line.category, destination:request?.destination ?? "–", arrived:"", arrivedISO:"", kam:quote?.kam ?? "KAM Queue", status:"Awaiting Receipt", quoteId, quantity:line.qty}));
        const optTasks: TaskItem[] = expectedItems.map((item, index) => ({id:Date.now() + index + 1, role:"OPT", title:`Accept goods: ${item.item}`, ref:item.id, owner:"OPT Queue", age:"just now", priority:"Normal", type:"warehouse_receive", quoteId, warehouseId:item.id}));
        warehouse = [...expectedItems, ...warehouse.filter((item) => item.quoteId !== quoteId)];
        nextTasks = [...optTasks, ...remainingTasks];
        updateQuote({procurementStatus:"Goods Ordered", fulfilmentStatus:expectedItems.length ? "Awaiting Warehouse Receipt" : "Goods Ordered", ...supplierPaymentRecord});
      } else if (task.type === "warehouse_receive" && task.warehouseId) {
        const iso = todayISO();
        warehouse = warehouse.map((item) => item.id === task.warehouseId ? {...item, status:"In Warehouse", arrivedISO:iso, arrived:displayDate(iso), warehouseNote:details.warehouseNote?.trim()} : item);
        const related = warehouse.filter((item) => item.quoteId === quoteId);
        const allReceived = related.length > 0 && related.every((item) => item.status === "In Warehouse" || item.status === "Shipped");
        const anyReceived = related.some((item) => item.status === "Partially Received" || item.status === "In Warehouse" || item.status === "Shipped");
        updateQuote({fulfilmentStatus:allReceived ? "In Warehouse" : anyReceived ? "Partially Received" : "Awaiting Warehouse Receipt"});
        const received = warehouse.find((item) => item.id === task.warehouseId);
        if (received) nextTasks = [{id:Date.now(), role:"OPT", title:`Mark as shipped: ${received.item}`, ref:received.id, owner:"OPT Queue", age:"just now", priority:"Normal", type:"warehouse_ship", quoteId, warehouseId:received.id}, ...remainingTasks];
      } else if (task.type === "warehouse_ship" && task.warehouseId) {
        warehouse = warehouse.map((item) => item.id === task.warehouseId ? {...item, status:"Shipped"} : item);
        const related = warehouse.filter((item) => item.quoteId === quoteId);
        if (related.length && related.every((item) => item.status === "Shipped")) updateQuote({fulfilmentStatus:"Shipped"});
      }
      return {...current, quotes, tasks:nextTasks, warehouse};
    });
    finishTask(`Task completed: ${task.title}`);
  };

  const acceptWarehouseItem = (item: WarehouseItem, warehouseNote = "") => {
    const task = data.tasks.find((row) => row.type === "warehouse_receive" && row.warehouseId === item.id);
    if (task) { runTask(task, {warehouseNote}); return; }
    const iso = todayISO();
    setData((current) => ({...current, warehouse:current.warehouse.map((row) => row.id === item.id ? {...row, status:"In Warehouse", arrivedISO:iso, arrived:displayDate(iso), warehouseNote:warehouseNote.trim()} : row), tasks:[{id:Date.now(), role:"OPT", title:`Mark as shipped: ${item.item}`, ref:item.id, owner:"OPT Queue", age:"just now", priority:"Normal", type:"warehouse_ship", quoteId:item.quoteId, warehouseId:item.id}, ...current.tasks.filter((task) => !(task.type === "warehouse_ship" && task.warehouseId === item.id))]}));
    toast(`${item.id} accepted into Warehouse.`);
  };

  const receiveTrackedParcels = (task: TaskItem | null, item: WarehouseItem, numbers: string[], warehouseNote = "") => {
    const currentItem = data.warehouse.find((row) => row.id === item.id);
    const existingReceived = currentItem?.trackingReceivedNumbers ?? [];
    const acceptedNumbers = [...new Set(numbers.filter((number) => currentItem?.trackingNumbers?.includes(number) && !existingReceived.includes(number)))];
    if (!currentItem || !acceptedNumbers.length) { toast("Select tracking numbers that have not been received yet."); return; }
    const nextReceived = [...new Set([...existingReceived, ...acceptedNumbers])];
    const allReceived = (currentItem.trackingNumbers ?? []).length > 0 && currentItem.trackingNumbers!.every((number) => nextReceived.includes(number));
    const iso = todayISO();
    setData((current) => {
      const latestItem = current.warehouse.find((row) => row.id === item.id);
      if (!latestItem) return current;
      const latestReceived = latestItem.trackingReceivedNumbers ?? [];
      const newlyReceived = [...new Set(acceptedNumbers.filter((number) => latestItem.trackingNumbers?.includes(number) && !latestReceived.includes(number)))];
      if (!newlyReceived.length) return current;
      const trackingReceivedNumbers = [...new Set([...latestReceived, ...newlyReceived])];
      const complete = (latestItem.trackingNumbers ?? []).length > 0 && latestItem.trackingNumbers!.every((number) => trackingReceivedNumbers.includes(number));
      const firstReceipt = latestItem.arrivedISO || iso;
      const noteLine = warehouseNote.trim() ? `${acceptedNumbers.join(", ")}: ${warehouseNote.trim()}` : "";
      const updatedWarehouse = current.warehouse.map((row) => row.id === item.id ? {
        ...row,
        trackingReceivedNumbers,
        status: complete ? "In Warehouse" : "Partially Received",
        arrivedISO: firstReceipt,
        arrived: latestItem.arrived || displayDate(iso),
        ...(noteLine ? {warehouseNote:[latestItem.warehouseNote, noteLine].filter(Boolean).join(" · ")} : {}),
      } : row);
      let tasks = current.tasks;
      if (complete) {
        const hasShipTask = tasks.some((row) => row.type === "warehouse_ship" && row.warehouseId === item.id);
        tasks = tasks.filter((row) => row.id !== task?.id && !(row.type === "warehouse_receive" && row.warehouseId === item.id));
        if (!hasShipTask) tasks = [{id:Date.now(), role:"OPT", title:`Mark as shipped: ${latestItem.item}`, ref:latestItem.id, owner:"OPT Queue", age:"just now", priority:"Normal", type:"warehouse_ship", quoteId:latestItem.quoteId, warehouseId:latestItem.id}, ...tasks];
      }
      const relatedId = task?.quoteId ?? task?.ref ?? latestItem.quoteId ?? latestItem.id;
      const related = updatedWarehouse.filter((row) => row.quoteId === relatedId);
      const fulfilmentStatus = related.length && related.every((row) => row.status === "In Warehouse" || row.status === "Shipped")
        ? "In Warehouse"
        : related.some((row) => row.status === "Partially Received" || row.status === "In Warehouse" || row.status === "Shipped")
          ? "Partially Received"
          : "Awaiting Warehouse Receipt";
      return {...current, warehouse:updatedWarehouse, tasks, quotes:current.quotes.map((quote) => quote.id === relatedId ? {...quote, fulfilmentStatus} : quote)};
    });
    setModal(null); setSelectedTask(null); setSelectedWarehouse(null); setSelectedTrackingNumbers([]);
    toast(allReceived ? `${item.item}: all parcels received. Ready for shipment.` : `${acceptedNumbers.length} parcel(s) received. Remaining tracking numbers stay open.`);
  };

  const openWarehouseReceive = (item: WarehouseItem) => {
    const task = data.tasks.find((row) => row.type === "warehouse_receive" && row.warehouseId === item.id) ?? null;
    setSelectedTask(task);
    setSelectedWarehouse(item);
    setSelectedTrackingNumbers((item.trackingNumbers ?? []).filter((number) => !(item.trackingReceivedNumbers ?? []).includes(number)));
    setModal("warehouseReceive");
  };

  const shipWarehouseItem = async (item: WarehouseItem) => {
    await onCommitShipment(item.id);
    toast(`${item.id} shipment saved successfully.`);
  };

  const nextRevisionId = (quote: QuoteItem) => {
    const base = quote.revisionOf ?? quote.id.replace(/-R\d+$/, "");
    const revisions = data.quotes.filter((item) => item.id === base || item.revisionOf === base).map((item) => Number(item.id.match(/-R(\d+)$/)?.[1] ?? 0));
    return `${base}-R${Math.max(0, ...revisions) + 1}`;
  };

  const editQuotation = (quote: QuoteItem) => {
    if (quote.status === "Pending Head KAM") {
      askConfirmation({title:"Withdraw Quotation for Editing", message:`Withdraw ${quote.id} from Head KAM approval and return it to Draft?`, confirmLabel:"Yes, withdraw and edit", onConfirm:() => { const draft = {...quote, status:"Draft"}; setData((current) => ({...current, quotes:current.quotes.map((item) => item.id === quote.id ? draft : item), tasks:current.tasks.filter((task) => !(task.ref === quote.id && task.role === "Head KAM"))})); setSelectedQuote(draft); setQuoteEditMode("edit"); setModal("quoteEdit"); }});
      return;
    }
    setSelectedQuote(quote);
    setQuoteEditMode(quote.status === "Draft" ? "edit" : "revision");
    setModal("quoteEdit");
  };

  const confirmQuoteAction = (id: string, action: string) => {
    const target = data.quotes.find((item) => item.id === id);
    if (target && ["submit", "approve", "send", "accept"].includes(action) && !isLatestQuoteRevision(target, data.quotes)) {
      toast(`${id} is an old revision. Open the newest revision to continue.`);
      return;
    }
    if (action === "accept") {
      const quote = data.quotes.find((item) => item.id === id);
      if (quote) { setSelectedQuote(quote); setModal("customerConfirmation"); }
      return;
    }
    if (action === "reopen") {
      const quote = data.quotes.find((item) => item.id === id);
      if (quote) askConfirmation({title:"Reopen Closed Order", message:`Reopen ${id} using the existing quotation price? The quotation is still within its 15-day validity period.`, confirmLabel:"Yes, reopen order", onConfirm:() => reopenClosedOrder(quote)});
      return;
    }
    const copy: Record<string, { title: string; message: string; label: string }> = {
      submit: { title:"Submit Quotation for Approval", message:`Submit ${id} to the Head of KAM? The quotation will move out of Draft.`, label:"Yes, submit quotation" },
      approve: { title:"Approve Quotation", message:`Approve ${id} as Head of KAM? PDF download will be unlocked immediately.`, label:"Yes, approve quotation" },
      send: { title:"Send Quotation to Customer", message:`Confirm that ${id} is ready to be sent to the customer.`, label:"Yes, mark as sent" },
    };
    const item = copy[action];
    if (!item) return;
    askConfirmation({ title:item.title, message:item.message, confirmLabel:item.label, onConfirm:() => quoteAction(id, action) });
  };

  const handleTaskAction = (task: TaskItem) => {
    if (task.type === "review_request" || (!task.type && task.ref.startsWith("REQ-"))) {
      const request = data.requests.find((item) => item.id === (task.requestId ?? task.ref));
      if (request) { setSelectedRequest(request); setModal("requestDetail"); }
      else toast("The related Customer Request could not be found.");
      return;
    }
    if (task.type === "create_quote") {
      const requestId = task.requestId ?? task.ref;
      if (!eligibleRequests.some((item) => item.id === requestId)) { toast("This Request does not currently contain an LS-approved item."); return; }
      setQuoteRequestId(requestId);
      setModal("quote");
      return;
    }
    if (["approve_quote", "send_quote", "confirm_customer"].includes(task.type ?? "") || (!task.type && data.quotes.some((item) => item.id === task.ref))) {
      const quote = data.quotes.find((item) => item.id === (task.quoteId ?? task.ref));
      if (quote) { setSelectedQuote(quote); setModal("quotePreview"); }
      else toast("The related Quotation could not be found.");
      return;
    }
    if (task.type === "approve_invoice" || (task.type === "send_invoice" && data.quotes.find(q=>q.id===(task.quoteId??task.ref))?.generatedInvoice)) {
      const quote=data.quotes.find(q=>q.id===(task.quoteId??task.ref));
      if(quote){setSelectedQuote(quote);setSelectedTask(task);setModal("invoicePreview");} return;
    }
    if(task.type === "issue_invoice") {
      const saved=data.quotes.find(q=>q.id===(task.quoteId??task.ref));
      if(!saved){toast("Quotation unavailable.");return;}
      if(saved.invoiceNumber || saved.invoiceFileKey || saved.invoiceFile) {
        askConfirmation({title:"Review Existing Invoice",message:`Approve existing invoice ${saved.invoiceNumber ?? saved.invoiceFile ?? saved.id}? Its amount and uploaded file will be retained.`,confirmLabel:"Approve Invoice",onConfirm:()=>runTask(task)});return;
      }
      try {
        const generated=generateInvoice(saved,data.requests.find(r=>r.id===saved.requestId),new Date().toISOString());
        const review={...invoiceTask(generated,"approve_invoice",task.id)};
        setData(current=>({...current,quotes:current.quotes.map(q=>q.id===saved.id?generated:q),tasks:current.tasks.map(t=>t.id===task.id?review:t)}));
        setSelectedQuote(generated);setSelectedTask(review);setModal("invoicePreview");
      }catch(error){toast((error as Error).message);}return;
    }
    if (["issue_invoice", "record_payment"].includes(task.type ?? "")) {
      setSelectedTask(task);
      setModal("taskFile");
      return;
    }
    if (task.type === "release_supplier_funds") {
      setSelectedTask(task);
      setModal("faDisbursement");
      return;
    }
    if (task.type === "purchase_goods" || task.type === "submit_supplier_documents") {
      setSelectedTask(task);
      setModal("procurement");
      return;
    }
    if (task.type === "warehouse_receive" && (task.warehouseId || task.ref)) {
      const item = data.warehouse.find((row) => row.id === (task.warehouseId || task.ref));
      if (!item) { toast("The related Warehouse item could not be found."); return; }
      setSelectedTask(task); setSelectedWarehouse(item); setSelectedTrackingNumbers([]); setModal("warehouseReceive");
      return;
    }
    if (task.type === "warehouse_ship" && task.warehouseId) {
      const item = data.warehouse.find((row) => row.id === task.warehouseId);
      if (!item) { toast("The related Warehouse item could not be found."); return; }
      askConfirmation({title:"Confirm Shipment", message:`Are you sure ${item.item} (${item.id}) has been shipped?`, confirmLabel:"Yes, mark as Shipped", onConfirm:() => runTask(task)});
      return;
    }
    const copy: Record<string, { title: string; message: string; label: string }> = {
      send_invoice: {title:"Confirm Invoice Sent", message:`Confirm that the invoice for ${task.ref} was sent to the customer?`, label:"Yes, invoice was sent"},
      verify_payment: {title:"Verify Customer Payment", message:`Confirm that FA verified the customer payment for ${task.ref}?`, label:"Yes, payment is verified"},
      purchase_goods: {title:"Confirm Goods Ordered", message:`Confirm that KAM ordered the goods for ${task.ref}?`, label:"Yes, goods are ordered"},
      warehouse_ship: {title:"Confirm Shipment", message:`Are you sure the goods ${task.ref} have been shipped?`, label:"Yes, mark as Shipped"},
      default: {title:"Open Related Work", message:`The related record for “${task.title}” is unavailable.`, label:"Close"},
    };
    const item = copy[task.type ?? "default"] ?? copy.default;
    askConfirmation({title:item.title, message:item.message, confirmLabel:item.label, onConfirm:() => task.type ? runTask(task) : void setConfirmation(null)});
  };

  const saveReconciliationCorrection = (details: {invoiceAmount:number; invoiceEnteredAmount:number; invoiceCurrency:string; invoiceExchangeRate:number; paymentAmount:number; paymentEnteredAmount:number; paymentCurrency:string; paymentExchangeRate:number; note:string}) => {
    if (!selectedQuote) return;
    const matched = reconciliationMatches({...selectedQuote, ...details});
    const patch: Partial<QuoteItem> = {invoiceEnteredAmount:details.invoiceEnteredAmount, invoiceCurrency:details.invoiceCurrency, invoiceExchangeRate:details.invoiceExchangeRate, invoiceAmount:details.invoiceAmount, paymentAmount:details.paymentAmount, paymentEnteredAmount:details.paymentEnteredAmount, paymentCurrency:details.paymentCurrency, paymentExchangeRate:details.paymentExchangeRate, reconciliationStatus:reconciliationMatches({...selectedQuote, ...details}) ? "Reconciled" : "Amount Difference", reconciliationNote:details.note.trim(), reconciliationUpdatedBy:currentUserName, reconciliationUpdatedAt:new Date().toISOString()};
    setData((current) => ({...current, quotes:current.quotes.map((quote) => quote.id === selectedQuote.id ? {...quote, ...patch} : quote)}));
    setSelectedQuote((current) => current ? {...current, ...patch} : current);
    setModal(null);
    toast(matched ? `${selectedQuote.id} is now reconciled.` : `${selectedQuote.id} was updated and still has an amount difference.`);
  };

  const closeOrder = (quote: QuoteItem, reason: string, details: string) => {
    const closedAt = new Date().toISOString();
    const hasOtherOpenQuote = data.quotes.some((item) => item.requestId === quote.requestId && item.id !== quote.id && item.status !== "Cancelled" && !item.status.startsWith("Closed -"));
    const nextTasks = data.tasks.filter((task) => {
      if (task.quoteId === quote.id || task.ref === quote.id) return false;
      if (!hasOtherOpenQuote && (task.requestId === quote.requestId || task.ref === quote.requestId)) return false;
      return true;
    });
    const closureDate = todayISO();
    const patch: Partial<QuoteItem> = {status:"Cancelled", fulfilmentStatus:"Order Cancelled", orderClosureReason:reason, orderClosureDetails:details || undefined, orderClosedAt:closedAt, orderClosedBy:currentUserName, updatedISO:closureDate, updated:`${displayDate(closureDate)} · just now`, reconciliationStatus:quote.paymentStatus === "Verified" ? quote.reconciliationStatus : "Closed - Cancelled"};
    const auditEntry: AuditEvent = {id:Date.now(), ref:quote.id, entityType:"Order Management", action:"Order closed / cancelled", details:`${reason}${details ? ` · ${details}` : ""}`, actor:currentUserName, actorRole:role, createdAt:closedAt};
    setData((current) => ({...current, quotes:current.quotes.map((item) => item.id === quote.id ? {...item, ...patch} : item), tasks:nextTasks, audit:[auditEntry, ...current.audit]}));
    setSelectedQuote((current) => current?.id === quote.id ? {...current, ...patch} : current);
    setModal(null);
    setConfirmation(null);
    toast(`${quote.id} closed / cancelled. Order history and files were retained.`);
  };

  const closePreQuotationRequest = (request: RequestItem, reason: string, details: string) => {
    if (data.quotes.some((quote) => quote.requestId === request.id)) {
      setModal(null);
      toast("A quotation now exists for this request. Close it from the Orders list instead.");
      return;
    }
    const closedAt = new Date().toISOString();
    const patch: Partial<RequestItem> = {status:"Cancelled", closureReason:reason, closureDetails:details || undefined, closedAt, closedBy:currentUserName};
    const auditEntry: AuditEvent = {id:Date.now(), ref:request.id, entityType:"Order Management", action:"Pre-quotation request closed / cancelled", details:`${reason}${details ? ` · ${details}` : ""}`, actor:currentUserName, actorRole:role, createdAt:closedAt};
    setData((current) => ({...current, requests:current.requests.map((item) => item.id === request.id ? {...item, ...patch} : item), tasks:current.tasks.filter((task) => task.requestId !== request.id && task.ref !== request.id), audit:[auditEntry, ...current.audit]}));
    setSelectedRequest((current) => current?.id === request.id ? {...current, ...patch} : current);
    setModal(null);
    setConfirmation(null);
    toast(`${request.id} closed / cancelled. Request history was retained.`);
  };

  const returnSupplierFundingTaskToKAM = (task: TaskItem) => {
    const quote = data.quotes.find((item) => item.id === (task.quoteId ?? task.ref));
    if (!canReturnSupplierFundsToKAM(quote, data.tasks, task, data.warehouse)) {
      toast("This order can no longer be returned to KAM. Refresh and check the supplier funding status.");
      return;
    }
    askConfirmation({
      title: "Return Order to KAM",
      message: `Return ${task.ref} to KAM to attach supplier documents? The FA task will close. Payment Verified will remain unchanged, and FA funding will not be recorded.`,
      confirmLabel: "Send back to KAM",
      onConfirm: () => {
        const now = new Date().toISOString();
        const result = returnSupplierFundsToKAM(data.quotes, data.tasks, task.id, Date.now(), currentUserName, now, data.warehouse);
        const updatedQuote = result.quotes.find((item) => item.id === (task.quoteId ?? task.ref));
        const kamTask = result.tasks.find((item) => item.type === "submit_supplier_documents" && (item.quoteId ?? item.ref) === (task.quoteId ?? task.ref));
        if (!updatedQuote || !kamTask) throw new Error("Could not return the order to KAM. Refresh and try again.");
        setData((current) => ({
          ...current,
          quotes: current.quotes.map((item) => item.id === updatedQuote.id ? updatedQuote : item),
          tasks: [kamTask, ...current.tasks.filter((item) => item.type !== "release_supplier_funds" || (item.quoteId ?? item.ref) !== updatedQuote.id)],
        }));
        toast(`${updatedQuote.id} returned to KAM. Payment Verified was kept unchanged.`);
      },
    });
  };

  const activeData = withPendingLSReviewTasks(activeRequestData(data));
  const eligibleRequests = activeData.requests.filter((request) => request.items.some((item) => isItemApproved(request, item)));
  let content: React.ReactNode;
  if (active === "orders") content = <OrderCenterView editCancellation={q=>{setSelectedQuote(q);setModal("editCancellation");}} role={role} openInvoice={(quote,edit)=>{setSelectedQuote(quote);setSelectedTask(null);setModal(edit?"invoiceEdit":"invoicePreview");}} data={activeData} canCancel={["Admin","Marketing","KAM"].includes(role)} onCancel={(quote) => {setSelectedQuote(quote);setModal("cancelOrder");}} onCancelRequest={(request) => {setSelectedRequest(request);setModal("cancelRequest");}}/>;
  else if (active === "archivedRequests") content = role !== "Admin" ? <EmptyState title="Admin only" detail="Only Admin may view and restore archived requests."/> : <><ModuleHeader eyebrow="Admin" title="Archived Requests" description="Request data, decisions and attachments are retained. Restore to return a request to its previous workflow."/><div className="table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>Request ID</th><th>Customer</th><th>Sales owner</th><th>Deleted at</th><th>Deleted by</th><th></th></tr></thead><tbody>{data.requests.filter(item => item.deletedAt).map(item => <tr key={item.id}><td>{item.id}</td><td>{item.customer}</td><td>{item.sales}</td><td>{item.deletedAt}</td><td>{item.deletedBy}</td><td><button className="row-action" onClick={() => askConfirmation({title:`Restore ${item.id}`,message:`Restore ${item.id} with all saved request data and LS decisions?`,confirmLabel:"Restore Request",onConfirm:async () => {await onArchiveRequest(item.id,"restore");toast(`${item.id} restored.`);}})}>Restore</button></td></tr>)}</tbody></table></div>{!data.requests.some(item => item.deletedAt) ? <EmptyState title="No archived requests" detail="Archived requests will appear here."/> : null}</div></>;
  else if (active === "requests") content = <RequestsView quotes={data.quotes} requests={activeData.requests} canCreate={["Admin","Sales"].includes(role)} currentUserName={currentUserName} onNew={() => setModal("request")} onSelect={(request) => { setSelectedRequest(request); setModal("requestDetail"); }}/>;
  else if (active === "quotations") content = <QuotationsView quotes={data.quotes} canCreate={["Admin","KAM"].includes(role)} onNew={() => setModal("quote")} onPreview={(quote) => { setSelectedQuote(quote); setModal("quotePreview"); }}/>;
  else if (active === "tasks") content = shipmentOrder ? <><button className="outline-button" onClick={() => setShipmentOrder(null)}>← Back to Task Center</button><p>Order: {data.warehouse.find((item) => shipmentKey(item) === shipmentOrder)?.quoteId ?? data.warehouse.find((item) => shipmentKey(item) === shipmentOrder)?.id} · Mark only the goods actually shipped. Remaining items stay in the queue.</p><WarehouseView key={shipmentOrder} items={data.warehouse.filter((item) => shipmentKey(item) === shipmentOrder)} canOperate={["Admin","OPT"].includes(role)} onAccept={openWarehouseReceive} onShip={(item) => askConfirmation({title:"Confirm Shipment", message:`Confirm that ${item.item} (${item.id}) has been shipped? Other items will not be changed.`, confirmLabel:"Yes, mark as Shipped", onConfirm:() => shipWarehouseItem(item)})}/></> : <TasksView tasks={activeData.tasks} quotes={data.quotes} warehouse={data.warehouse} role={role} onAction={handleTaskAction} onOpenShipment={setShipmentOrder} onReturnSupplierDocuments={returnSupplierFundingTaskToKAM} onEditTracking={(item)=>{setSelectedWarehouse(item);setModal("trackingNumbers");}} onReceiveTracking={(task,item,numbers)=>{setSelectedTask(task);setSelectedWarehouse(item);setSelectedTrackingNumbers(numbers);setModal("warehouseReceive");}}/>;
  else if (active === "warehouse") content = <WarehouseView items={data.warehouse} canOperate={["Admin","OPT"].includes(role)} onAccept={openWarehouseReceive} onShip={(item) => askConfirmation({title:"Confirm Shipment", message:`Are you sure ${item.item} (${item.id}) has been shipped?`, confirmLabel:"Yes, mark as Shipped", onConfirm:() => shipWarehouseItem(item)})}/>;
  else if (active === "documents") content = <DocumentArchiveView quotes={data.quotes} role={role} onPreview={(quote)=>{setSelectedQuote(quote);setModal("quotePreview");}} onInvoice={(quote)=>{setSelectedQuote(quote);setSelectedTask(null);setModal("invoicePreview");}} onReceipt={(quote)=>{setSelectedQuote(quote);setModal("receiptPreview");}}/>;
  else if (active === "reports") content = <ReconciliationView quotes={data.quotes} role={role} onEdit={(quote) => { setSelectedQuote(quote); setModal("reconciliationEdit"); }}/>;
  else if (active === "rawData") content = <RawDataView data={activeData} role={role}/>;
  else if (active === "users") content = <UserManagementView role={role}/>;
  else if (active === "exchangeRates") content = <ExchangeRateMasterView rates={data.exchangeRates} currentUserName={currentUserName} onSave={(rate)=>askConfirmation({title:"Activate Fixed Exchange Rate",message:`Activate 1 ${rate.currency} = ${rate.thbPerUnit} THB from ${displayDate(rate.effectiveFrom)} through ${displayDate(rate.effectiveTo)}?`,confirmLabel:"Yes, activate rate",onConfirm:()=>{setData((current)=>({...current,exchangeRates:[rate,...current.exchangeRates.map((item)=>item.currency===rate.currency?{...item,status:"Inactive" as const}:item)]}));toast(`${rate.currency} fixed rate activated.`);}})}/>;
  else content = <PriceMasterView versions={data.versions} setVersions={(updater) => setData((current) => ({...current, versions:updater(current.versions)}))} toast={toast} onActivate={(version) => askConfirmation({title:"Activate Price Version", message:`Activate ${version.name}? This version will become the active Price Master.`, confirmLabel:"Yes, activate version", onConfirm:() => { setData((current) => ({...current, versions:current.versions.map((item) => item.id === version.id ? {...item, status:"Active", effective:displayDate(todayISO()), rates:item.rates.replace("ready for preview", "activated")} : {...item, status:"Inactive"})})); toast(`${version.name} is now active.`); }})}/>;

  return <>{content}
    {modal === "request" ? <RequestModal requests={data.requests} reservedRequestIds={data.reservedRequestIds} currentUserName={currentUserName} onClose={() => setModal(null)} onSubmit={(request) => askConfirmation({title:"Create Customer Request", message:`Create ${request.id} with ${request.items.length} item(s) and assign it to LS?`, confirmLabel:"Yes, create request", onConfirm:async () => { await onCreateRequest(request); setModal(null); toast("Request saved to shared workspace and assigned to LS."); }})}/> : null}
    {modal === "requestEdit" && selectedRequest ? <RequestModal requests={data.requests} initialRequest={selectedRequest} currentUserName={currentUserName} onClose={() => setModal("requestDetail")} onSubmit={(request) => askConfirmation({title:"Save Request Changes", message:`Save changes to ${request.id}? Unchanged items keep their LS result; edited or new items return to Pending.`, confirmLabel:"Yes, save changes", onConfirm:() => saveEditedRequest(request)})}/> : null}
    {modal === "quote" ? <QuoteModal requests={eligibleRequests} quotes={data.quotes} exchangeRates={data.exchangeRates} initialRequestId={quoteRequestId} currentUserName={currentUserName} onClose={() => { setModal(null); setQuoteRequestId(undefined); }} onSubmit={(quote) => { const saveQuote = () => { setData((current) => ({...current, quotes:[quote, ...current.quotes], tasks:quote.status === "Pending Head KAM" ? [{id:Date.now(), role:"Head KAM", title:`Approve quotation ${quote.id}`, ref:quote.id, quoteId:quote.id, owner:"Head KAM", age:"just now", priority:"Normal", type:"approve_quote"}, ...current.tasks.filter((task) => !(task.type === "create_quote" && task.ref === quote.requestId))] : current.tasks.filter((task) => !(task.type === "create_quote" && task.ref === quote.requestId))})); finishTask(quote.status === "Draft" ? "Quotation draft saved. The KAM task is now complete." : "Quotation submitted to the Head of KAM."); }; if (quote.status === "Draft") saveQuote(); else askConfirmation({title:"Submit Quotation to Head KAM", message:`Create ${quote.id} and submit it for Head KAM approval?`, confirmLabel:"Yes, submit quotation", onConfirm:saveQuote}); }}/> : null}
    {modal === "quoteEdit" && selectedQuote ? <QuoteModal
      requests={eligibleRequests}
      quotes={data.quotes}
      exchangeRates={data.exchangeRates}
      initialQuote={selectedQuote}
      outputId={quoteEditMode === "revision" ? nextRevisionId(selectedQuote) : selectedQuote.id}
      revisionOf={quoteEditMode === "revision" ? (selectedQuote.revisionOf ?? selectedQuote.id.replace(/-R\d+$/, "")) : selectedQuote.revisionOf}
      currentUserName={currentUserName}
      onClose={() => setModal("quotePreview")}
      onSubmit={(quote) => {
        const saveQuote = () => {
          setData((current) => {
            const supersededQuoteIds = quoteEditMode === "revision"
              ? new Set(current.quotes.filter((item) => item.id !== quote.id && quoteRevisionFamily(item) === quoteRevisionFamily(quote)).map((item) => item.id))
              : new Set<string>();
            const outboundTasks = current.tasks.filter((task) =>
              !( ["approve_quote", "send_quote", "confirm_customer"].includes(task.type ?? "") && supersededQuoteIds.has(task.quoteId ?? task.ref) )
            );
            const tasks = quote.status === "Pending Head KAM"
              ? [{id:Date.now(), role:"Head KAM", title:`Approve quotation ${quote.id}`, ref:quote.id, quoteId:quote.id, owner:"Head KAM", age:"just now", priority:"Normal" as const, type:"approve_quote" as const}, ...outboundTasks.filter((task) => task.ref !== quote.id)]
              : outboundTasks.filter((task) => !(task.ref === quote.id && task.role === "Head KAM"));
            return {
              ...current,
              quotes:quoteEditMode === "revision" ? [quote, ...current.quotes] : current.quotes.map((item) => item.id === quote.id ? quote : item),
              tasks,
            };
          });
          setSelectedQuote(quote);
          setModal("quotePreview");
          toast(quoteEditMode === "revision" ? `Revision ${quote.id} created.` : `${quote.id} updated.`);
        };
        if (quote.status === "Draft") saveQuote();
        else askConfirmation({title:"Submit Updated Quotation", message:`Save ${quote.id} and submit it to Head KAM?`, confirmLabel:"Yes, save and submit", onConfirm:saveQuote});
      }}
    /> : null}
    {modal === "invoiceEdit" && selectedQuote?.generatedInvoice && ["FA","Admin"].includes(role) ? <FullInvoiceEditor key={selectedQuote.id} invoice={selectedQuote.generatedInvoice} request={data.requests.find(r=>r.id===selectedQuote.requestId)} onClose={()=>setModal(null)} onSave={invoice=>{
      const latest=data.quotes.find(q=>q.id===selectedQuote.id);
      if(!latest || JSON.stringify(latest.generatedInvoice)!==JSON.stringify(selectedQuote.generatedInvoice)){toast("Invoice changed. Reopen the latest version.");return;}
      if(data.quotes.some(q=>q.id!==latest.id && q.invoiceNumber?.toLowerCase()===invoice.number.toLowerCase())){toast("Invoice number already exists.");return;}
      const updated={...latest,generatedInvoice:invoice,invoiceNumber:invoice.number,invoiceAmount:invoice.quote.value,invoiceEnteredAmount:invoice.quote.quotedValue,invoiceCurrency:invoice.quote.currency,invoiceExchangeRate:invoice.quote.exchangeRate};
      if(updated.paymentAmount!=null) updated.reconciliationStatus=reconciliationMatches(updated)?"Reconciled":"Amount Difference";
      setData(current=>({...current,quotes:current.quotes.map(q=>q.id===updated.id?updated:q)}));
      setSelectedQuote(updated);setModal("invoicePreview");
    }}/> : null}
    {modal === "invoiceEdit" && selectedQuote?.generatedInvoice && role==="KAM" ? <Modal title="Edit Invoice" subtitle={selectedQuote.generatedInvoice.number} onClose={()=>setModal(null)}>
      <form onSubmit={event=>{
        event.preventDefault();
        const fields=new FormData(event.currentTarget);
        const customer=String(fields.get("customer")).trim();
        const paymentTerms=String(fields.get("terms")).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
        if (!customer || !paymentTerms.length) {toast("Enter a billing name and payment terms.");return;}
        const original=selectedQuote.generatedInvoice!;
        const live=data.quotes.find(q=>q.id===selectedQuote.id);
        if (JSON.stringify(live?.generatedInvoice)!==JSON.stringify(original)) {toast("Invoice changed. Reopen it to edit the latest version.");return;}
        const updated={...original,quote:{...original.quote,customer},paymentTerms};
        setData(current=>({...current,quotes:current.quotes.map(q=>q.id===selectedQuote.id?{...q,generatedInvoice:updated}:q)}));
        setSelectedQuote({...selectedQuote,generatedInvoice:updated});
        setModal("invoicePreview");
      }}>
        <label className="field"><span>Billing name</span><input name="customer" required maxLength={200} defaultValue={selectedQuote.generatedInvoice.quote.customer}/></label>
        <label className="field"><span>Payment terms (one per line)</span><textarea name="terms" required maxLength={5000} rows={6} defaultValue={selectedQuote.generatedInvoice.paymentTerms.join("\n")}/></label>
        <div className="modal-actions"><button type="button" className="outline-button" onClick={()=>setModal(null)}>Cancel</button><button className="primary-button">Save Invoice</button></div>
      </form></Modal> : null}
    {modal === "invoicePreview" && selectedQuote?.generatedInvoice ? <QuotePreview quote={selectedQuote.generatedInvoice.quote} request={selectedQuote.generatedInvoice.customer ?? data.requests.find(r=>r.id===selectedQuote.requestId)} invoice={selectedQuote.generatedInvoice} role={role} onClose={()=>setModal(null)} onAction={()=>{}} onEdit={()=>{}} invoiceAction={selectedTask && (role==="Admin" || role===selectedTask.role) ? {label:selectedTask.type==="approve_invoice" ? "FA: Approve Invoice" : "KAM: Mark Invoice Sent",run:()=>askConfirmation({title:selectedTask.type==="approve_invoice" ? "Approve Generated Invoice" : "Confirm Invoice Sent",message:`Confirm ${selectedQuote.invoiceNumber}?`,confirmLabel:"Confirm",onConfirm:()=>runTask(selectedTask)})} : undefined}/> : null}
    {modal === "receiptPreview" && selectedQuote ? <QuotePreview quote={selectedQuote} request={data.requests.find((item) => item.id === selectedQuote.requestId)} role={role} receipt onClose={() => setModal(null)} onAction={confirmQuoteAction} onEdit={editQuotation}/> : null}
    {modal === "quotePreview" && selectedQuote ? <QuotePreview quote={selectedQuote} quotes={data.quotes} onOpenQuote={setSelectedQuote} request={data.requests.find((item) => item.id === selectedQuote.requestId)} role={role} onClose={() => setModal(null)} onAction={confirmQuoteAction} onEdit={editQuotation}/> : null}
    {modal === "requestDetail" && selectedRequest ? <RequestDetail request={selectedRequest} onArchive={canArchiveRequest(selectedRequest,{role,name:currentUserName}) ? () => askConfirmation({title:`Archive ${selectedRequest.id}`,message:`Delete / archive ${selectedRequest.id}? All request data and LS history will be retained. Admin can restore it. Linked requests cannot be archived.`,confirmLabel:"Archive Request",onConfirm:async () => {await onArchiveRequest(selectedRequest.id,"archive");setModal(null);toast(`${selectedRequest.id} archived.`);}}) : undefined} canEdit={["Admin","Sales"].includes(role)} canReview={["Admin","LS"].includes(role)} canRequestReReview={["Admin","Sales","LS"].includes(role)} onClose={() => setModal(null)} onEdit={() => setModal("requestEdit")} onReview={(items) => askConfirmation({title:"Save Item-level LS Review", message:`Save the shipping decision for all ${items.length} item(s) in ${selectedRequest.id}?`, confirmLabel:"Yes, save item decisions", onConfirm:() => saveRequestReview(items)})} onReReview={requestItemReReview}/> : null}
    {modal === "customerConfirmation" && selectedQuote ? <CustomerConfirmationModal quote={selectedQuote} onClose={() => setModal(null)} onSubmit={(details) => askConfirmation(details.outcome === "Confirmed" ? {title:"Confirm Customer Acceptance", message:`Record that ${selectedQuote.customer} confirmed ${selectedQuote.id} via ${details.channel}? Only the FA invoice-upload task will be created now.`, confirmLabel:"Yes, record confirmation", onConfirm:() => recordCustomerAcceptance(selectedQuote, details)} : {title:"Close Order Without Confirmation", message:`Close ${selectedQuote.id} because the customer did not confirm (${details.reason})? All open tasks for this order will be removed.`, confirmLabel:"Yes, close order", onConfirm:() => recordCustomerAcceptance(selectedQuote, details)})}/> : null}
    {modal === "taskFile" && selectedTask ? <TaskFileModal task={selectedTask} exchangeRates={data.exchangeRates} quote={data.quotes.find((quote) => quote.id === (selectedTask.quoteId ?? selectedTask.ref))} onClose={() => setModal(null)} onSubmit={(details) => askConfirmation(details.paymentOutcome === "Not Paid" ? {title:"Close Unpaid Order", message:`Close ${selectedTask.ref} as Not Paid because ${details.nonPaymentReason}? No further task will be created.`, confirmLabel:"Yes, close order", onConfirm:() => runTask(selectedTask, details)} : {title:selectedTask.type === "issue_invoice" ? "Confirm Invoice Upload" : "Confirm Customer Payment", message:`Save ${details.fileName} for ${selectedTask.ref} and move the workflow to the next stage?`, confirmLabel:"Yes, save and continue", onConfirm:() => runTask(selectedTask, details)})}/> : null}
    {modal === "faDisbursement" && selectedTask ? <FADisbursementModal task={selectedTask} quote={data.quotes.find((quote)=>quote.id===(selectedTask.quoteId??selectedTask.ref))} onClose={() => setModal(null)} onSubmit={(details) => askConfirmation({title:"Confirm Purchase Funding", message:`Confirm FA ${details.route === "Transfer to KAM" ? "transferred funds to KAM" : "paid the supplier directly"} ${money(details.amount)} for ${selectedTask.ref}? This will move the order to OPT.`, confirmLabel:"Yes, save funding", onConfirm:() => runTask(selectedTask, {supplierFundingRoute:details.route, supplierPaymentAmount:details.amount, supplierFundingDate:details.date, supplierFundingNote:details.note, fileName:details.fileName, fileKey:details.fileKey})})}/> : null}
    {modal === "procurement" && selectedTask ? <ProcurementModal task={selectedTask} quote={data.quotes.find((quote)=>quote.id===(selectedTask.quoteId??selectedTask.ref))} onClose={() => setModal(null)} onSubmit={(details) => selectedTask.type === "submit_supplier_documents" ? askConfirmation({title:"Submit Supplier Documents",message:`Submit ${details.supplierDocuments?.length ?? 0} supplier document(s) and ${money(details.amount)} for ${selectedTask.ref} to FA?`,confirmLabel:"Submit Documents & Amount",onConfirm:() => runTask(selectedTask,{supplierDocuments:details.supplierDocuments ?? [],supplierRequestedAmount:details.amount})}) : askConfirmation({title:details.method === "FA Paid Supplier Directly" ? "Confirm Supplier Amount and Order" : "Confirm Supplier Payment and Order", message:details.method === "FA Paid Supplier Directly" ? "Confirm KAM recorded " + money(details.amount) + " as the total paid to the supplier for " + selectedTask.ref + " and that the goods were ordered after FA paid directly." : "Confirm KAM paid " + money(details.amount) + " to the supplier for " + selectedTask.ref + " by " + details.method + " and ordered the goods?", confirmLabel:"Yes, save procurement", onConfirm:() => runTask(selectedTask, {supplierPaymentMethod:details.method, supplierPaymentAmount:details.amount, supplierPaymentSlips:details.supplierPaymentSlips ?? []})})}/> : null}
    {modal === "warehouseReceive" && selectedWarehouse ? <WarehouseReceiveModal item={selectedWarehouse} trackingNumbers={selectedTrackingNumbers} onClose={() => setModal(null)} onSubmit={(note) => selectedTrackingNumbers.length ? askConfirmation({title:"Confirm Parcel Receipt", message:`Confirm receipt of ${selectedTrackingNumbers.length} selected parcel(s) for ${selectedWarehouse.item} (${selectedWarehouse.id})? Other tracking numbers will remain open.${note ? " The inspection note will be saved." : ""}`, confirmLabel:`Accept ${selectedTrackingNumbers.length} parcel(s)`, onConfirm:() => receiveTrackedParcels(selectedTask,selectedWarehouse,selectedTrackingNumbers,note)}) : askConfirmation({title:"Accept Goods into Warehouse", message:`Confirm that ${selectedWarehouse.item} (${selectedWarehouse.id}) arrived? Storage aging starts today${note ? " and the inspection note will be saved" : ""}.`, confirmLabel:"Yes, accept goods", onConfirm:() => { if(selectedTask) runTask(selectedTask,{warehouseNote:note}); else {acceptWarehouseItem(selectedWarehouse,note); setModal(null);} }})}/> : null}
    {modal === "trackingNumbers" && selectedWarehouse ? <TrackingNumbersModal item={selectedWarehouse} onClose={() => setModal(null)} onSave={(numbers)=>{setData((current)=>({...current,warehouse:current.warehouse.map((item)=>item.id===selectedWarehouse.id?{...item,trackingNumbers:numbers,trackingReceivedNumbers:(item.trackingReceivedNumbers??[]).filter((number)=>numbers.includes(number))}:item)}));setModal(null);toast("Parcel tracking saved.");}}/> : null}
    {modal === "reconciliationEdit" && selectedQuote ? <ReconciliationEditModal quote={selectedQuote} onClose={() => setModal(null)} onSubmit={(details) => askConfirmation({title:"Confirm Reconciliation Correction", message:`Update ${selectedQuote.id} to Invoice ${money(details.invoiceAmount)} THB and Customer Payment ${currencyMoney(details.paymentEnteredAmount,details.paymentCurrency)} (${money(details.paymentAmount)} THB equivalent)? The reason will be saved in the audit record.`, confirmLabel:"Yes, save correction", onConfirm:() => saveReconciliationCorrection(details)})}/> : null}
    {modal==="editCancellation" && role==="Admin" && selectedQuote ? <CancelOrderModal order={selectedQuote} correction={{reason:selectedQuote.orderClosureReason??selectedQuote.customerNonPaymentReason??"",details:selectedQuote.orderClosureDetails??""}} onClose={()=>setModal(null)} onSubmit={(reason,details)=>{
      const latest=data.quotes.find(q=>q.id===selectedQuote.id);
      if(!latest || latest.status!==selectedQuote.status || latest.orderClosureReason!==selectedQuote.orderClosureReason || latest.orderClosureDetails!==selectedQuote.orderClosureDetails){toast("Order changed. Reopen the cancellation to edit.");return;}
      setData(current=>({...current,quotes:current.quotes.map(q=>q.id===selectedQuote.id?{...q,orderClosureReason:reason,orderClosureDetails:details}:q)}));
      setModal(null);
    }}/> : null}
    {modal === "cancelOrder" && selectedQuote ? <CancelOrderModal order={selectedQuote} onClose={() => setModal(null)} onSubmit={(reason,details) => askConfirmation({title:"Confirm Close / Cancel Order",message:`Close ${selectedQuote.id} at its current stage because “${reason}”${details ? `: ${details}` : ""}? Open tasks will stop. Saved financial and shipment history will remain.`,confirmLabel:"Yes, close order",onConfirm:() => closeOrder(selectedQuote,reason,details)})}/> : null}
    {modal === "cancelRequest" && selectedRequest ? <CancelOrderModal order={selectedRequest} itemType="request" onClose={() => setModal(null)} onSubmit={(reason,details) => askConfirmation({title:"Confirm Close / Cancel Request",message:`Close ${selectedRequest.id} because “${reason}”${details ? `: ${details}` : ""}? Related LS / KAM tasks will stop. Request history will remain.`,confirmLabel:"Yes, close request",onConfirm:() => closePreQuotationRequest(selectedRequest,reason,details)})}/> : null}
    {confirmation ? <ConfirmActionModal confirmation={confirmation} onClose={() => setConfirmation(null)}/> : null}
    {toastMessage ? <div className="toast"><span>✓</span>{toastMessage}</div> : null}
  </>;
}
