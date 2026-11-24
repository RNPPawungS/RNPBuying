"use client";
import { pendingRequestDrafts } from "./pending-request-drafts";
import { submitCustomerRequest } from "./request-intake";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import OperationsModule, { EMPTY_DATA, FREE_STORAGE_DAYS, withPendingLSReviewTasks, type AppData, type RequestItem, type UserRole } from "./modules";
import { productionQuotes, uniqueDashboardQuotes, dashboardPaymentVerified, dashboardCustomerConfirmed, dashboardOpenForecast } from "./dashboard-quote-metrics";
import { quotationCategoryValue } from "./quotation-pricing";
import { taskQueueCount } from "./shipment-queue";
import { activeRequestData } from "./request-archive";
import { saveShipment } from "./save-shipment";
import { createSharedRefresh } from "./shared-refresh";
import { isLostOrder, lostReasonCounts } from "./lost-reasons";

type NavId = "archivedRequests" | "dashboard" | "orders" | "requests" | "quotations" | "tasks" | "warehouse" | "documents" | "reports" | "rawData" | "users" | "prices" | "exchangeRates";

const DRAFT_KEY = "rnp-pending-intake-v1";
const STORAGE_KEY = "rnp-buying-trial-v2";
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "THB", maximumFractionDigits: 0 }).format(value);

function daysInStorage(arrivedISO: string) {
  const start = new Date(`${arrivedISO}T00:00:00`);
  return Math.max(0, Math.floor((Date.now() - start.getTime()) / 86400000));
}

function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    orders: <><path d="M4 7h16M4 12h16M4 17h10"/><circle cx="19" cy="17" r="2"/></>,
    requests: <><path d="M8 7h8M8 12h8M8 17h5"/><rect x="3" y="3" width="18" height="18" rx="3"/></>,
    quotations: <><path d="M7 3h8l4 4v14H7z"/><path d="M15 3v5h5M10 12h6M10 16h6"/></>,
    tasks: <><path d="m9 11 2 2 4-5"/><path d="M19 12a7 7 0 1 1-2.05-4.95"/></>,
    warehouse: <><path d="m3 8 9-5 9 5-9 5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></>,
    documents: <><path d="M7 3h8l4 4v14H7z"/><path d="M15 3v5h5M10 12h6M10 16h6"/><path d="M4 7v13a1 1 0 0 0 1 1h2"/></>,
    prices: <><path d="M20 12V6a2 2 0 0 0-2-2H8L4 8v10a2 2 0 0 0 2 2h6"/><path d="M8 4v4H4M16 15h5M18.5 12.5v5"/></>,
    exchangeRates: <><circle cx="12" cy="12" r="9"/><path d="M7 9h10M7 15h10M9 6l-2 3 2 3M15 12l2 3-2 3"/></>,
    reports: <><path d="M4 19V5M4 19h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/></>,
    rawData: <><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></>,
    filter: <><path d="M4 5h16M7 12h10M10 19h4"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></>,
    chart: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></>,
    forecast: <><path d="m3 17 6-6 4 4 8-9"/><path d="M15 6h6v6"/></>,
    box: <><path d="m3 8 9-5 9 5-9 5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.dashboard}</svg>;
}

function Dashboard({ data:raw, onNavigate }: { data: AppData; onNavigate: (target: NavId) => void }) {
  const quotes=productionQuotes(raw.quotes);
  const realRequests=new Set(quotes.map(q=>q.requestId));
  const anyOrder=new Set(raw.quotes.map(q=>q.requestId));
  const realOrders=new Set(quotes.map(q=>q.id));
  const data={...raw,quotes,requests:raw.requests.filter(r=>r.closureReason!=="Test Order" && (!anyOrder.has(r.id)||realRequests.has(r.id))),warehouse:raw.warehouse.filter(w=>!w.quoteId || realOrders.has(w.quoteId))};
  const [range, setRange] = useState("all");
  const [country, setCountry] = useState("all");
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Bangkok"});
  const [start,setStart]=useState(today), [end,setEnd]=useState(today);
  const countries=[...new Set(data.requests.map(r=>r.destination).filter(Boolean))].sort();
  const inRange=(iso:string)=> range==="all" || Boolean(iso && (range==="custom"?iso.slice(0,10)>=start && iso.slice(0,10)<=end : iso.startsWith(start.slice(0,range==="year"?4:range==="month"?7:10))));
  const requests = data.requests.filter((item) => inRange(item.createdISO) && (country === "all" || item.destination === country));
  const requestDestinations = new Map(data.requests.map((item) => [item.id, item.destination]));
  const lostOrders = data.quotes.filter((item) => isLostOrder(item) && inRange(item.orderClosedAt?.slice(0,10) || item.updatedISO) && (country === "all" || requestDestinations.get(item.requestId) === country));
  const lostPreQuotationRequests = data.requests.filter((item) => item.status === "Cancelled" && !item.deletedAt && !data.quotes.some((quote) => quote.requestId === item.id) && inRange(item.closedAt?.slice(0,10) || item.createdISO) && (country === "all" || item.destination === country));
  const warehouse = data.warehouse.filter(item=>inRange(item.arrivedISO) && (country==="all" || item.destination===country));
  const saleDate=(q:typeof quotes[number])=>q.faVerifiedAt?.slice(0,10) || q.paymentDate || q.updatedISO;
  const paid=uniqueDashboardQuotes(quotes.filter(dashboardPaymentVerified)).map(x=>x.quote).filter(q=>inRange(saleDate(q)) && (country==="all" || requestDestinations.get(q.requestId)===country));
  const totalSales=paid.reduce((sum,q)=>sum+(q.verifiedSales?.total??q.invoiceAmount??q.generatedInvoice?.quote.value??q.value),0);
  const categoryValue = (list: typeof quotes, categories: string[]) => list.reduce((sum, quote) => sum + quotationCategoryValue(quote, categories), 0);
  const goodsActual = paid.reduce((sum,q)=>sum+(q.verifiedSales?.goods??quotationCategoryValue(q.generatedInvoice?.quote??q,["Goods"])),0);
  const domesticActual = paid.reduce((sum,q)=>sum+(q.verifiedSales?.domestic??quotationCategoryValue(q.generatedInvoice?.quote??q,["Domestic Shipping"])),0);
  const internationalActual = paid.reduce((sum,q)=>sum+(q.verifiedSales?.international??quotationCategoryValue(q.generatedInvoice?.quote??q,["International Shipping"])),0);
  const quotationStage = uniqueDashboardQuotes(data.quotes)
    .filter(({ quote, issuedISO }) => inRange(issuedISO) && (country === "all" || requestDestinations.get(quote.requestId) === country))
    .map(({ quote }) => quote);
  const confirmedStage = quotationStage.filter(dashboardCustomerConfirmed);
  const paymentStage = confirmedStage.filter(dashboardPaymentVerified);
  const internationalForecast = categoryValue(quotationStage.filter(dashboardOpenForecast), ["International Shipping"]);
  const confirmedConversion = quotationStage.length ? confirmedStage.length / quotationStage.length * 100 : 0;
  const paymentConversion = confirmedStage.length ? paymentStage.length / confirmedStage.length * 100 : 0;
  const overallConversion = quotationStage.length ? paymentStage.length / quotationStage.length * 100 : 0;
  const risks = warehouse.filter((item) => item.status !== "Shipped").map((item) => ({...item, days: daysInStorage(item.arrivedISO)})).filter((item) => item.days >= 10).sort((a, b) => b.days - a.days);
  const lostReasons = lostReasonCounts([...lostOrders,...lostPreQuotationRequests]);
  const kpis = [
    { label: "Unique Customers", value: String(new Set(requests.map((item) => (item.customerId || item.customer).toLowerCase())).size), foot: "Counted by Customer ID", icon: "users", target: "requests" as NavId },
    { label:"Total Sales",value:money(totalSales),foot:"Verified invoice total · all charges",icon:"chart",target:"quotations" as NavId },
    { label: "International Shipping Sales", value: money(internationalActual), foot: "Primary recognized sales value", icon: "globe", target: "quotations" as NavId, accent: true },
    { label: "Goods Purchased Value", value: money(goodsActual), foot: "Pass-through goods cost · not sales", icon: "box", target: "quotations" as NavId },
    { label: "Domestic Shipping", value: money(domesticActual), foot: "Shown separately from international sales", icon: "box", target: "quotations" as NavId },
    { label: "Overall Conversion", value: `${overallConversion.toFixed(1)}%`, foot: "Quotation → Payment Verified", icon: "chart", target: "quotations" as NavId },
    { label: "Intl. Shipping Forecast", value: money(internationalForecast), foot: "Unique quotes · latest non-Draft revision · unpaid pipeline", icon: "forecast", target: "quotations" as NavId },
    { label: "Storage Risk", value: `${risks.length} items`, foot: "Day 10 or later", icon: "box", target: "warehouse" as NavId },
  ];
  const funnel = [
    { name: "Quotation", value: quotationStage.length, conversion:quotationStage.length ? 100 : 0, detail:"unique quotation families" },
    { name: "Customer Confirmed", value: confirmedStage.length, conversion:confirmedConversion, detail:"from Quotation" },
    { name: "Payment Verified", value: paymentStage.length, conversion:paymentConversion, detail:"from Confirmation" },
  ];
  const aliases:Record<string,string>={whatsapp:"WhatsApp",whatapps:"WhatsApp",wechat:"WeChat",facebook:"Facebook","line oa":"LINE OA",tiktok:"TikTok"};
  const palette: Record<string, string> = {
    Facebook: "#B71F30",
    WhatsApp: "#444047",
    "LINE OA": "#E7919C",
    WeChat: "#B9B3B5",
    TikTok: "#702238",
    Website: "#CB5869",
    Referral: "#8C747C",
    "Walk-in": "#E8C7CD",
  };
  const counts=new Map<string,number>();
  for(const r of requests){const name=aliases[r.source?.trim().toLowerCase()]||r.source?.trim()||"Other";counts.set(name,(counts.get(name)??0)+1);}
  let offset=0;
  const channels=[...counts].map(([name,count])=>{const pct=count/requests.length*100,color=palette[name]??"#777277";const from=offset;offset+=pct;return {name,count,pct,color,segment:`${color} ${from}% ${offset}%`};});
  const totals=new Map<string,number>();
  for(const q of paid){const day=saleDate(q).slice(0,10);totals.set(day,(totals.get(day)??0)+(q.verifiedSales?.international??quotationCategoryValue(q.generatedInvoice?.quote??q,["International Shipping"])));}
  const dailySales=[...totals].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>({date,day:date.slice(5),value}));
  const monthlyInternationalSales = dailySales.reduce((sum, item) => sum + item.value, 0);
  const maxRevenue = Math.max(1, ...dailySales.map((item) => item.value));

  return <>
    <div className="section-toolbar">
      <div><p className="eyebrow">Business overview</p><h2>Buying Service Overview</h2><p>Customer, quotation, forecast and warehouse performance from shared workspace data.</p></div>
      <div className="filter-row"><label className="filter-button"><Icon name="calendar"/><select aria-label="Date range" value={range} onChange={e=>setRange(e.target.value)}>{[["all","All time"],["day","Day"],["month","Month"],["year","Year"],["custom","Date range"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>{range!=="all" && <input aria-label="Period start" type={range==="month"?"month":range==="year"?"number":"date"} value={start.slice(0,range==="year"?4:range==="month"?7:10)} onChange={e=>setStart(e.target.value+(range==="year"?"-01-01":range==="month"?"-01":""))}/>} {range==="custom" && <input aria-label="Period end" type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/>}<label className="filter-button"><Icon name="filter"/><select aria-label="Country" value={country} onChange={(event) => setCountry(event.target.value)}><option value="all">All countries</option>{countries.map((item) => <option key={item}>{item}</option>)}</select></label></div>
    </div>
    <div className="demo-strip"><strong>Operation flow:</strong><span>Request</span><i>→</i><span>LS Item Review</span><i>→</i><span>Quotation & Approval</span><i>→</i><span>Customer Confirmation</span><i>→</i><span>Invoice & Payment</span><i>→</i><span>Warehouse & Ship</span></div>
    <section className="kpi-grid" aria-label="Executive KPIs">{kpis.map((kpi) => <button className={`kpi-card${kpi.accent ? " accent" : ""}`} key={kpi.label} onClick={() => onNavigate(kpi.target)}><div className="kpi-head"><span className="kpi-label">{kpi.label}</span><span className="kpi-icon"><Icon name={kpi.icon}/></span></div><div className="kpi-value">{kpi.value}</div><div className="kpi-foot">{kpi.foot}</div></button>)}</section>
    <section className="dashboard-grid">
      <div className="stack">
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">International Shipping Sales</h3><p className="panel-subtitle">{money(monthlyInternationalSales)} · Daily recognized sales for the selected period</p></div></div>{monthlyInternationalSales > 0 ? <div className="daily-chart-scroll"><div className="bar-chart daily-bar-chart">{dailySales.map((item) => <div className="bar-column" key={item.date} title={`${item.date} · ${money(item.value)}`}><strong>{item.value ? money(item.value) : ""}</strong><i className={item.value ? "" : "zero"} style={{height:item.value ? `${Math.max(8, item.value / maxRevenue * 100)}%` : "3px"}}/><span>{item.day}</span></div>)}</div></div> : <div className="empty-panel">No accepted international shipping sales in this period.</div>}</article>
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Quotation Conversion Funnel</h3><p className="panel-subtitle">Unique quotation families · latest non-Draft revision · filtered by first issue date and country</p></div><button className="mini-link" onClick={() => onNavigate("quotations")}>View quotations</button></div><div className="conversion-funnel">{funnel.map((item, index) => <div className={`funnel-stage stage-${index + 1}`} key={item.name}><span><strong>{item.name}</strong><small>{item.detail}</small></span><b>{item.value}<small> quotations</small></b><em>{item.conversion.toFixed(1)}%</em></div>)}</div><div className="overall-conversion"><span>Overall Conversion</span><strong>{overallConversion.toFixed(1)}%</strong><small>{paymentStage.length} of {quotationStage.length} unique quotations reached Payment Verified</small></div></article>
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Lost Order Reasons</h3><p className="panel-subtitle">{lostReasons.total} lost / cancelled orders · percentage of all lost orders within the selected filters</p></div></div>{lostReasons.total ? <div className="lost-reason-list">{lostReasons.reasons.map((item) => <div className="lost-reason-row" key={item.reason}><div className="lost-reason-label"><strong>{item.reason}</strong><span>{item.count} orders · {item.percentage.toFixed(1)}%</span></div><div className="lost-reason-track"><i style={{width:`${item.percentage}%`}}/></div></div>)}</div> : <div className="empty-panel">No lost orders in this date range.</div>}</article>
      </div>
      <div className="stack">
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Storage Risk</h3><p className="panel-subtitle">Goods approaching the {FREE_STORAGE_DAYS}-day free storage limit</p></div><button className="mini-link" onClick={() => onNavigate("warehouse")}>View warehouse</button></div>{risks.length ? <div className="risk-list">{risks.slice(0,4).map((item) => <div className="risk-item" key={item.id}><span className={`day-badge${item.days >= FREE_STORAGE_DAYS ? " critical" : ""}`}>{item.days}D</span><span className="risk-copy"><strong>{item.item}</strong><span>{item.id} · {item.destination}</span></span><span className="risk-status">{item.days > FREE_STORAGE_DAYS ? "CHARGE APPLIES" : item.days === FREE_STORAGE_DAYS ? "LAST FREE DAY" : `${FREE_STORAGE_DAYS - item.days} DAYS LEFT`}</span></div>)}</div> : <div className="empty-panel">No at-risk warehouse items.</div>}</article>
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Customer Source</h3><p className="panel-subtitle">Request volume by acquisition channel</p></div></div>{requests.length ? <div className="channel-grid"><div className="donut solid-donut" style={{background:`conic-gradient(${channels.map(c=>c.segment).join(",")})`}}><span><strong>{requests.length}</strong><small>requests</small></span></div><div className="channel-list">{channels.map((item) => <div className="channel-row" key={item.name}><i className="channel-swatch" style={{background:item.color}}/><span>{item.name}</span><strong>{item.count} · {item.pct.toFixed(0)}%</strong></div>)}</div></div> : <div className="empty-panel">No customer data yet.</div>}</article>
      </div>
    </section>
  </>;
}

export default function WorkspaceApp({ authenticatedUser }: { authenticatedUser: {email:string; name:string} }) {
  const [active, setActive] = useState<NavId>("dashboard");
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [hydrated, setHydrated] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<UserRole | null>(null);
  const [accountName, setAccountName] = useState(authenticatedUser.name);
  const [accountError, setAccountError] = useState("");
  const [syncStatus, setSyncStatus] = useState("Checking account…");
  const [drafts, setDrafts] = useState<RequestItem[]>([]);
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [syncConflict, setSyncConflict] = useState(false);
  const [sharedUpdate, setSharedUpdate] = useState(false);
  const revisionRef = useRef(0);
  const lastSavedRef = useRef("");
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const dataRef = useRef(data);
  dataRef.current = data;
  const manualSavingRef = useRef(false);
  const autoSavingRef = useRef(false);
  const blockedSaveRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const warnOnLeave = (event: BeforeUnloadEvent) => {
      if (manualSavingRef.current || (lastSavedRef.current && JSON.stringify(dataRef.current) !== lastSavedRef.current)) {
        event.preventDefault(); event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warnOnLeave);
    return () => window.removeEventListener("beforeunload", warnOnLeave);
  }, []);

  const keepDraft = (request:RequestItem) => {
    const stored=JSON.parse(window.localStorage.getItem(DRAFT_KEY)||"[]") as RequestItem[];
    const pending=[request,...stored.filter(r=>r.id!==request.id)];
    window.localStorage.setItem(DRAFT_KEY,JSON.stringify(pending));setDrafts(pending);
  };
  const commitRequestCreation = async (request:RequestItem) => {
    keepDraft(request);
    if(manualSavingRef.current || autoSavingRef.current || JSON.stringify(dataRef.current)!==lastSavedRef.current) throw new Error("Wait for the current changes to save. Your request draft has been kept.");
    manualSavingRef.current=true;setIntakeBusy(true);
    if(saveTimerRef.current)clearTimeout(saveTimerRef.current);
    try {
      await saveQueueRef.current;
      const saved=await submitCustomerRequest(request);
      const next={...EMPTY_DATA,...saved.data,audit:saved.data.audit??dataRef.current.audit};
      revisionRef.current=saved.revision;lastSavedRef.current=JSON.stringify(next);dataRef.current=next;setData(next);
      const pending=(JSON.parse(window.localStorage.getItem(DRAFT_KEY)||"[]") as RequestItem[]).filter(r=>r.id!==request.id);
      window.localStorage.setItem(DRAFT_KEY,JSON.stringify(pending));setDrafts(pending);
      setSyncStatus("Request and LS task saved to shared workspace");
    } catch(error) {setSyncStatus(error instanceof Error?error.message:"Request not saved; draft kept");throw error;}
    finally{manualSavingRef.current=false;setIntakeBusy(false);}
  };

  const commitShipment = async (warehouseId: string) => {
    if (manualSavingRef.current) throw new Error("A save is already in progress. Please wait.");
    if (syncConflict || blockedSaveRef.current) throw new Error("Refresh to load the latest saved data before retrying.");
    manualSavingRef.current = true;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    try {
      await saveQueueRef.current;
      if (blockedSaveRef.current) throw new Error("A previous save was not confirmed. Refresh before retrying.");
      setSyncStatus("Saving shipment — please keep this page open…");
      const {next, revision} = await saveShipment(dataRef.current, warehouseId, revisionRef.current);
      revisionRef.current = revision;
      lastSavedRef.current = JSON.stringify(next);
      dataRef.current = next;
      setData(next);
      setSyncStatus("Shipment saved successfully");
    } catch (error) {
      blockedSaveRef.current = true;
      setSyncConflict(true);
      setSyncStatus("Shipment save not confirmed — reload latest data before retrying");
      throw new Error(`${error instanceof Error ? error.message : "Connection interrupted."} No success was confirmed. Reload latest data; if this item is still In Warehouse, retry Mark as Shipped.`);
    } finally { manualSavingRef.current = false; }
  };

  const commitRequestArchive = async (requestId:string, action:"archive"|"restore") => {
    if (manualSavingRef.current || syncConflict || blockedSaveRef.current) throw new Error("Wait for the current save or reload latest data before retrying.");
    if (JSON.stringify(dataRef.current) !== lastSavedRef.current) throw new Error("Wait until shared data is up to date before archiving or restoring.");
    manualSavingRef.current = true;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    try {
      await saveQueueRef.current;
      if (blockedSaveRef.current || JSON.stringify(dataRef.current) !== lastSavedRef.current) throw new Error("Save pending changes before archiving. Wait for shared data to be up to date, then retry.");
      const response = await fetch("/api/data",{method:"PATCH",headers:{"content-type":"application/json","x-app-revision":String(revisionRef.current)},body:JSON.stringify({requestId,action})});
      const result = await response.json() as {ok?:boolean; revision?:number; error?:string};
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Archive action was not confirmed.");
      const loaded = await fetch("/api/data",{cache:"no-store"});
      const latest = await loaded.json() as {data:AppData; revision:number};
      if (!loaded.ok || !latest.data || latest.revision < result.revision!) { blockedSaveRef.current = true; setSyncConflict(true); throw new Error("Reload latest data to confirm the saved action."); }
      const next = {...EMPTY_DATA,...latest.data};
      revisionRef.current = latest.revision;
      lastSavedRef.current = JSON.stringify(next);
      dataRef.current = next;
      setData(next);
      setSyncStatus(action === "archive" ? "Request archived successfully" : "Request restored successfully");
    } finally { manualSavingRef.current = false; }
  };

  useEffect(() => {
    const loadAccount = async () => {
      try {
        const response = await fetch("/api/users", {cache:"no-store"});
        const result = await response.json() as {current?:{role:UserRole; name:string}; error?:string};
        if (!response.ok || !result.current) throw new Error(result.error ?? "Account not found");
        setRole(result.current.role);
        setAccountName(result.current.name);
        setSyncStatus("Loading shared data…");
      } catch (reason) { setAccountError(reason instanceof Error ? reason.message : "Account access failed"); setSyncStatus("Access not assigned"); }
    };
    void loadAccount();
  }, []);

  useEffect(() => {
    if (!role) return;
    let cancelled = false;
    const load = async () => {
      let local: AppData | null = null;
      try { const saved = window.localStorage.getItem(STORAGE_KEY); if (saved) local = JSON.parse(saved) as AppData; } catch { window.localStorage.removeItem(STORAGE_KEY); }
      try {
        const response = await fetch("/api/data", { cache:"no-store" });
        if (!response.ok) throw new Error("Shared data unavailable");
        const result = await response.json() as { data: AppData; empty: boolean; revision:number };
        if (cancelled) return;
        revisionRef.current = result.revision ?? 0;
        // Preserve all unsaved pending requests before server hydration replaces local data.
        const pending=JSON.parse(window.localStorage.getItem(DRAFT_KEY)||"[]") as RequestItem[];
        const unsaved=pendingRequestDrafts(pending,local?.requests??[],result.data.requests,result.data.reservedRequestIds??result.data.requests.map(r=>r.id),{role,name:accountName});
        window.localStorage.setItem(DRAFT_KEY,JSON.stringify(unsaved));setDrafts(unsaved);

        const hasLocal = local && [local.requests, local.quotes, local.tasks, local.warehouse, local.versions, local.exchangeRates ?? []].some((list) => list.length);
        if (result.empty && hasLocal) {
          const restored = {...EMPTY_DATA, ...(local as AppData), audit:(local as AppData).audit ?? []};
          setData(restored);
          const seeded = await fetch("/api/data", {method:"PUT", headers:{"content-type":"application/json", "x-app-revision":String(revisionRef.current)}, body:JSON.stringify(local)});
          if (seeded.ok) {
            const saved = await seeded.json() as {revision:number};
            revisionRef.current = saved.revision;
            lastSavedRef.current = JSON.stringify(restored);
          }
        } else {
          const loaded = {...EMPTY_DATA, ...(result.data ?? EMPTY_DATA), audit:result.data?.audit ?? []};
          setData(loaded);
          lastSavedRef.current = JSON.stringify(loaded);
        }
        setSyncStatus("Shared data is up to date");
      } catch {
        if (!cancelled && local) setData({...EMPTY_DATA, ...local, audit:local.audit ?? []});
        if (!cancelled) setSyncStatus("Offline browser copy");
      } finally { if (!cancelled) setHydrated(true); }
    };
    void load();
    return () => { cancelled = true; };
  }, [role]);

  useEffect(() => {
    if (!hydrated || !role || syncConflict || manualSavingRef.current || blockedSaveRef.current) return;
    const serialized = JSON.stringify(data);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    if (serialized === lastSavedRef.current) return;
    const timer = window.setTimeout(() => {
      const saveSnapshot = async () => {
        if (blockedSaveRef.current) return;
        if (serialized === lastSavedRef.current) return;
        try {
          autoSavingRef.current = true;
          setSyncStatus("Saving…");
          const response = await fetch("/api/data", {method:"PUT", headers:{"content-type":"application/json", "x-app-revision":String(revisionRef.current)}, body:serialized});
          if (response.status === 409) {
            blockedSaveRef.current = true;
            setSyncConflict(true);
            setSyncStatus("Newer shared data is available — refresh required");
            return;
          }
          if (response.ok) {
            const saved = await response.json() as {revision:number};
            revisionRef.current = saved.revision;
            lastSavedRef.current = serialized;
            setSyncStatus("Shared data is up to date");
          } else { const failure=await response.json().catch(()=>({})); blockedSaveRef.current = true; setSyncConflict(true); setSyncStatus(failure.error || "Save failed — unsaved changes kept on this device"); }
        } catch { blockedSaveRef.current = true; setSyncConflict(true); setSyncStatus("Save not confirmed — reload latest data"); }
        finally { autoSavingRef.current = false; }
      };
      saveQueueRef.current = saveQueueRef.current.then(saveSnapshot, saveSnapshot);
    }, 450);
    saveTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [data, hydrated, role, syncConflict]);

  useEffect(() => {
    if (!hydrated || !role) return;
    const refresh = createSharedRefresh<AppData>({
      visible: () => document.visibilityState === "visible",
      revision: () => revisionRef.current,
      safe: () => !manualSavingRef.current && !autoSavingRef.current && !blockedSaveRef.current
        && Boolean(lastSavedRef.current) && JSON.stringify(dataRef.current) === lastSavedRef.current
        && !document.querySelector('.content form, [role="dialog"], [role="alertdialog"]'),
      read: async (signal) => {
        const response = await fetch("/api/data", {method:"GET", cache:"no-store", signal});
        if (!response.ok) throw new Error("Shared refresh unavailable");
        const snapshot = await response.json() as {data:AppData; revision:number};
        if (!snapshot.data || !Array.isArray(snapshot.data.tasks)) throw new Error("Invalid shared snapshot");
        return snapshot;
      },
      apply: (snapshot) => {
        const next = {...EMPTY_DATA, ...snapshot.data, audit:snapshot.data.audit ?? []};
        revisionRef.current = snapshot.revision;
        lastSavedRef.current = JSON.stringify(next);
        dataRef.current = next;
        setData(next);
        setSharedUpdate(false);
        setSyncStatus("Shared data is up to date");
      },
      notify: () => setSharedUpdate(true),
    });
    const check = () => { void refresh.check(); };
    const timer = window.setInterval(check, 15_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      refresh.stop(); window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [hydrated, role]);

  const reloadSharedUpdate = () => {
    if (manualSavingRef.current || autoSavingRef.current) {
      window.alert("A save is in progress. Please wait before reloading."); return;
    }
    const localWork = JSON.stringify(dataRef.current) !== lastSavedRef.current
      || Boolean(document.querySelector('.content form, [role="dialog"], [role="alertdialog"]'));
    if (localWork && !window.confirm("Reload the latest shared data? Unsaved changes and open form edits will be discarded. Cancel to keep your work.")) return;
    window.location.reload();
  };

  const activeData = withPendingLSReviewTasks(activeRequestData(data));
  const canSeeAllTasks = Boolean(role && ["Admin","Marketing","KAM","Executive"].includes(role));
  const visibleTasks = role ? (canSeeAllTasks ? activeData.tasks : activeData.tasks.filter((task) => task.role === role)) : [];
  const visibleTaskCount = taskQueueCount(visibleTasks, data.warehouse, canSeeAllTasks || role === "OPT");
  const pendingRequestCount = role === "LS"
    ? activeData.requests.filter((item) => item.status === "Pending LS Review").length
    : role === "Sales"
      ? activeData.requests.filter((item) => item.status === "Need More Info").length
      : role === "Admin"
        ? activeData.requests.filter((item) => ["Pending LS Review","Need More Info"].includes(item.status)).length
        : 0;
  const pendingQuoteCount = data.quotes.filter((item) => ["Draft","Pending Head KAM","Approved","Sent to Customer"].includes(item.status)).length;
  const allNavItems: Array<{ id: NavId; label: string; count?: number; roles?: UserRole[] }> = [
    { id: "dashboard", label: "Executive Dashboard", roles:["Admin","Marketing","Executive"] },
    { id: "tasks", label: "Task Center", count: visibleTaskCount, roles:["Admin","Marketing","Executive","LS","KAM","Head KAM","FA","OPT"] },
    { id: "requests", label: "Customer Requests", count: pendingRequestCount, roles:["Admin","Sales","LS","KAM","Head KAM"] },
    { id: "quotations", label: "Quotations", count: pendingQuoteCount, roles:["Admin","KAM","Head KAM","FA"] },
    { id: "warehouse", label: "Warehouse Aging", count: data.warehouse.filter((item) => item.status !== "Shipped").length, roles:["Admin","KAM","OPT"] },
    { id: "orders", label: "Order Management", roles:["Admin","Marketing","KAM","FA"] },
    { id: "documents", label: "Document Archive", roles:["Admin","KAM","FA"] },
    { id: "rawData", label: "Raw Data", roles:["Admin","FA"] },
    { id: "archivedRequests", label: "Archived Requests", roles:["Admin"] },
    { id: "users", label: "User Management", roles:["Admin"] },
    { id: "exchangeRates", label: "Exchange Rate Master", roles:["Admin"] },
  ];
  const navItems = allNavItems.filter((item) => role && (!item.roles || item.roles.includes(role)));
  useEffect(() => { if (role && navItems.length && !navItems.some((item) => item.id === active)) setActive(navItems[0].id); }, [role]);
  const title = navItems.find((item) => item.id === active)?.label ?? "Executive Dashboard";
  const storageRisk = data.warehouse.filter((item) => item.status !== "Shipped" && daysInStorage(item.arrivedISO) >= 10).length;
  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return [
      ...activeData.requests.filter((item) => `${item.id} ${item.customerId ?? ""} ${item.customer} ${item.destination}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:`${item.customerId ? `${item.customerId} · ` : ""}${item.customer}`, target:"requests" as NavId})),
      ...data.quotes.filter((item) => `${item.id} ${item.customer}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:item.customer, target:"quotations" as NavId})),
      ...data.warehouse.filter((item) => `${item.id} ${item.customer} ${item.item}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:item.item, target:"warehouse" as NavId})),
    ].slice(0,6);
  }, [data, search]);

  const resetTrial = () => {
    if (!window.confirm("Clear all trial data saved in this browser? This cannot be undone.")) return;
    setData(EMPTY_DATA);
    setActive("dashboard");
  };

  if (!role) return <main className="access-screen"><section><img src="/rnp-logo-clean.png" alt="RNP Express"/><p className="eyebrow">RNP Buying Workspace</p><h1>{accountError ? "Account access required" : "Checking your account…"}</h1><p>{accountError || "Please wait while we load your assigned role."}</p><strong>{authenticatedUser.email}</strong>{accountError ? <><p>Ask an Admin to add this email in User Management.</p><a className="primary-button" href="/signout-with-chatgpt?return_to=/">Sign in with another email</a></> : null}</section></main>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand-lockup"><span className="brand-copy"><strong>RNP BUYING</strong><span>Workspace</span></span></div>
      <p className="nav-label">Workspace</p>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map((item) => <button key={item.id} className={`nav-button${active === item.id ? " active" : ""}`} onClick={() => setActive(item.id)} title={item.label}><Icon name={item.id}/><span>{item.label}</span>{item.count ? <i className="nav-count">{item.count}</i> : null}</button>)}</nav>
      <div className="sidebar-footer"><div className="role-chip"><span className="avatar">{accountName.slice(0,2).toUpperCase()}</span><span><strong>{accountName}</strong><span>{role}</span></span></div><a className="reset-button" href="/signout-with-chatgpt?return_to=/">Sign out</a>{role === "Admin" ? <button className="reset-button" onClick={resetTrial}>Clear trial data</button> : null}</div>
    </aside>
    <main className="main-area">
      {drafts.length ? <div className="demo-strip" role="status"><strong>{drafts.length} unsaved Customer Request draft(s)</strong><span>{drafts.map(r=>r.id).join(", ")} · Not yet visible to LS.</span>{["Admin","Sales"].includes(role) ? <button className="mini-link" disabled={intakeBusy} onClick={async()=>{for(const draft of drafts){try{await commitRequestCreation(draft);}catch{break;}}}}>Save drafts to shared workspace</button> : <span>Sign in as Sales owner or Admin on this device to recover these drafts.</span>}</div> : null}
      {syncConflict ? <div className="demo-strip"><strong>Save requires attention:</strong><span>A save was not confirmed or newer data is available. Reload before continuing.</span><button className="mini-link" onClick={() => window.location.reload()}>Reload latest data</button></div> : null}
      {sharedUpdate ? <div className="demo-strip" role="status"><strong>New shared update available</strong><span>Your current work has been kept. Reload to see the latest tasks and statuses.</span><button className="mini-link" onClick={reloadSharedUpdate}>Reload latest data</button></div> : null}
      <header className="topbar"><div className="page-heading"><h1>{title}</h1><p>{syncStatus} · Viewing as {role}</p></div><div className="top-actions"><label className="search-box"><Icon name="search"/><input placeholder="Search customers, quotations or goods" aria-label="Global search" value={search} onChange={(event) => setSearch(event.target.value)}/></label>{search ? <div className="search-popover"><strong>Search results</strong>{searchResults.length ? searchResults.map((item) => <button key={`${item.target}-${item.label}`} onClick={() => { setActive(item.target); setSearch(""); }}><span>{item.label}</span><small>{item.detail}</small></button>) : <p>No matching records.</p>}</div> : null}<button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications((value) => !value)}><Icon name="bell"/></button>{showNotifications ? <div className="notification-popover"><strong>Items requiring action</strong><button onClick={() => { setActive("tasks"); setShowNotifications(false); }}>{visibleTaskCount} open tasks<span>Open Task Center →</span></button><button onClick={() => { setActive("warehouse"); setShowNotifications(false); }}>{storageRisk} storage-risk items<span>Open Warehouse →</span></button></div> : null}</div></header>
      <div className="content">{active === "dashboard" ? <Dashboard data={activeData} onNavigate={setActive}/> : <OperationsModule onCreateRequest={commitRequestCreation} active={active} data={data} setData={setData} role={role} currentUserName={accountName} onArchiveRequest={commitRequestArchive} onCommitShipment={commitShipment} onReturnToTasks={() => setActive("tasks")}/>}</div>
    </main>
  </div>;
}
