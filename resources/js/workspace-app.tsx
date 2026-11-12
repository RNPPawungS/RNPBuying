"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import OperationsModule, { EMPTY_DATA, type AppData, type UserRole } from "./modules";
import { taskQueueCount } from "./shipment-queue";
import { saveShipment } from "./save-shipment";

type NavId = "dashboard" | "orders" | "requests" | "quotations" | "tasks" | "warehouse" | "documents" | "reports" | "rawData" | "users" | "prices" | "exchangeRates";

const channelColors = ["#b51f2a", "#c64a53", "#d46f76", "#df9298", "#e9b1b5", "#f1cdd0", "#f7e5e7"];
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

function Dashboard({ data, onNavigate }: { data: AppData; onNavigate: (target: NavId) => void }) {
  const [range, setRange] = useState("all");
  const [country, setCountry] = useState("all");
  const now = new Date();
  const [salesMonth, setSalesMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2,"0")}`);
  const countries = useMemo(() => Array.from(new Set([...data.requests.map((item) => item.destination), ...data.warehouse.map((item) => item.destination)])).sort(), [data]);
  const inRange = (iso: string) => {
    if (range === "all") return true;
    const date = new Date(`${iso}T00:00:00`);
    if (range === "30") return Date.now() - date.getTime() <= 30 * 86400000;
    const now = new Date();
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  };
  const requests = data.requests.filter((item) => inRange(item.createdISO) && (country === "all" || item.destination === country));
  const requestIds = new Set(requests.map((item) => item.id));
  const quotes = data.quotes.filter((item) => inRange(item.updatedISO) && (country === "all" || requestIds.has(item.requestId)));
  const warehouse = data.warehouse.filter((item) => country === "all" || item.destination === country);
  const recognized = quotes.filter((item) => item.paymentStatus === "Verified" || ["Payment Verified","Ready to Order","Awaiting Warehouse Receipt","Partially Received","In Warehouse","Shipped"].includes(item.fulfilmentStatus ?? ""));
  const categoryValue = (list: typeof quotes, categories: string[]) => list.reduce((sum, quote) => sum + quote.lines.filter((line) => categories.includes(line.category)).reduce((lineSum, line) => lineSum + Math.max(0, line.qty * line.unitPrice - line.discount) * (line.tax === "VAT 7% Exclusive" ? 1.07 : 1), 0), 0);
  const goodsActual = categoryValue(recognized, ["Goods"]);
  const domesticActual = categoryValue(recognized, ["Domestic Shipping"]);
  const internationalActual = categoryValue(recognized, ["International Shipping"]);
  const internationalForecast = categoryValue(quotes.filter((item) => item.status !== "Draft"), ["International Shipping"]);
  const quotationStage = quotes.filter((quote) => quote.status !== "Draft");
  const paymentStage = quotationStage.filter((quote) => quote.paymentStatus === "Verified" || ["Payment Verified","Ready to Order","Awaiting Warehouse Receipt","Partially Received","In Warehouse","Shipped"].includes(quote.fulfilmentStatus ?? ""));
  const shippedStage = paymentStage.filter((quote) => {
    const relatedGoods = warehouse.filter((item) => item.quoteId === quote.id);
    return quote.fulfilmentStatus === "Shipped" || (relatedGoods.length > 0 && relatedGoods.every((item) => item.status === "Shipped"));
  });
  const paymentConversion = quotationStage.length ? paymentStage.length / quotationStage.length * 100 : 0;
  const shippedConversion = paymentStage.length ? shippedStage.length / paymentStage.length * 100 : 0;
  const overallConversion = quotationStage.length ? shippedStage.length / quotationStage.length * 100 : 0;
  const risks = warehouse.filter((item) => item.status !== "Shipped").map((item) => ({...item, days: daysInStorage(item.arrivedISO)})).filter((item) => item.days >= 10).sort((a, b) => b.days - a.days);
  const kpis = [
    { label: "Unique Customers", value: String(new Set(requests.map((item) => (item.customerId || item.customer).toLowerCase())).size), foot: "Counted by Customer ID", icon: "users", target: "requests" as NavId },
    { label: "International Shipping Sales", value: money(internationalActual), foot: "Primary recognized sales value", icon: "globe", target: "quotations" as NavId, accent: true },
    { label: "Goods Purchased Value", value: money(goodsActual), foot: "Pass-through goods cost · not sales", icon: "box", target: "quotations" as NavId },
    { label: "Domestic Shipping", value: money(domesticActual), foot: "Shown separately from international sales", icon: "box", target: "quotations" as NavId },
    { label: "Overall Conversion", value: `${overallConversion.toFixed(1)}%`, foot: "Quotation → Shipped", icon: "chart", target: "quotations" as NavId },
    { label: "Intl. Shipping Forecast", value: money(internationalForecast), foot: "International shipping pipeline", icon: "forecast", target: "quotations" as NavId },
    { label: "Storage Risk", value: `${risks.length} items`, foot: "Day 10 or later", icon: "box", target: "warehouse" as NavId },
  ];
  const funnel = [
    { name: "Quotation", value: quotationStage.length, conversion:100, detail:"issued quotation numbers" },
    { name: "Payment Verified", value: paymentStage.length, conversion:paymentConversion, detail:"from Quotation" },
    { name: "Shipped", value: shippedStage.length, conversion:shippedConversion, detail:"from Payment" },
  ];
  const channels = Array.from(new Set(requests.map((item) => item.source))).map((name, index) => {
    const count = requests.filter((item) => item.source === name).length;
    return { name, pct: requests.length ? count / requests.length * 100 : 0, color: channelColors[index % channelColors.length] };
  });
  const countryRequestIds = new Set(data.requests.filter((item) => country === "all" || item.destination === country).map((item) => item.id));
  const monthAccepted = data.quotes.filter((quote) => {
    const saleDate = quote.faVerifiedAt?.slice(0,10) || quote.customerConfirmedAt?.slice(0,10) || quote.updatedISO;
    return (quote.paymentStatus === "Verified" || ["Payment Verified","Ready to Order","Awaiting Warehouse Receipt","Partially Received","In Warehouse","Shipped"].includes(quote.fulfilmentStatus ?? "")) && saleDate.startsWith(salesMonth) && (country === "all" || countryRequestIds.has(quote.requestId));
  });
  const [salesYear, salesMonthNumber] = salesMonth.split("-").map(Number);
  const daysInSalesMonth = new Date(salesYear, salesMonthNumber, 0).getDate();
  const dailySales = Array.from({length:daysInSalesMonth}, (_, index) => {
    const day = index + 1;
    const date = `${salesMonth}-${String(day).padStart(2,"0")}`;
    const dayQuotes = monthAccepted.filter((quote) => (quote.faVerifiedAt?.slice(0,10) || quote.customerConfirmedAt?.slice(0,10) || quote.updatedISO) === date);
    return {day, date, value:categoryValue(dayQuotes, ["International Shipping"])};
  });
  const monthlyInternationalSales = dailySales.reduce((sum, item) => sum + item.value, 0);
  const maxRevenue = Math.max(1, ...dailySales.map((item) => item.value));

  return <>
    <div className="section-toolbar">
      <div><p className="eyebrow">Business overview</p><h2>Buying Service Overview</h2><p>Customer, quotation, forecast and warehouse performance from shared workspace data.</p></div>
      <div className="filter-row"><button className="primary-button" onClick={() => onNavigate("requests")}>Open Workflow</button><label className="filter-button"><Icon name="calendar"/><select aria-label="Date range" value={range} onChange={(event) => setRange(event.target.value)}><option value="all">All time</option><option value="30">Last 30 days</option><option value="month">This month</option></select></label><label className="filter-button"><Icon name="filter"/><select aria-label="Country" value={country} onChange={(event) => setCountry(event.target.value)}><option value="all">All countries</option>{countries.map((item) => <option key={item}>{item}</option>)}</select></label></div>
    </div>
    <div className="demo-strip"><strong>Operation flow:</strong><span>Request</span><i>→</i><span>LS Item Review</span><i>→</i><span>Quotation & Approval</span><i>→</i><span>Customer Confirmation</span><i>→</i><span>Invoice & Payment</span><i>→</i><span>Warehouse & Ship</span></div>
    <section className="kpi-grid" aria-label="Executive KPIs">{kpis.map((kpi) => <button className={`kpi-card${kpi.accent ? " accent" : ""}`} key={kpi.label} onClick={() => onNavigate(kpi.target)}><div className="kpi-head"><span className="kpi-label">{kpi.label}</span><span className="kpi-icon"><Icon name={kpi.icon}/></span></div><div className="kpi-value">{kpi.value}</div><div className="kpi-foot">{kpi.foot}</div></button>)}</section>
    <section className="dashboard-grid">
      <div className="stack">
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">International Shipping Sales</h3><p className="panel-subtitle">{money(monthlyInternationalSales)} · Daily recognized sales for the selected month</p></div><label className="month-picker"><span>Month</span><input type="month" value={salesMonth} onChange={(event) => setSalesMonth(event.target.value)}/></label></div>{monthlyInternationalSales > 0 ? <div className="daily-chart-scroll"><div className="bar-chart daily-bar-chart">{dailySales.map((item) => <div className="bar-column" key={item.date} title={`${item.date} · ${money(item.value)}`}><strong>{item.value ? money(item.value) : ""}</strong><i className={item.value ? "" : "zero"} style={{height:item.value ? `${Math.max(8, item.value / maxRevenue * 100)}%` : "3px"}}/><span>{item.day}</span></div>)}</div></div> : <div className="empty-panel">No accepted international shipping sales in this month.</div>}</article>
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Quotation Conversion Funnel</h3><p className="panel-subtitle">Counted by Quotation No. within the selected date and country filters</p></div><button className="mini-link" onClick={() => onNavigate("quotations")}>View quotations</button></div><div className="conversion-funnel">{funnel.map((item, index) => <div className={`funnel-stage stage-${index + 1}`} key={item.name}><span><strong>{item.name}</strong><small>{item.detail}</small></span><b>{item.value}<small> quotations</small></b><em>{item.conversion.toFixed(1)}%</em></div>)}</div><div className="overall-conversion"><span>Overall Conversion</span><strong>{overallConversion.toFixed(1)}%</strong><small>{shippedStage.length} of {quotationStage.length} quotations reached Shipped</small></div></article>
      </div>
      <div className="stack">
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Storage Risk</h3><p className="panel-subtitle">Goods approaching the 14-day free storage limit</p></div><button className="mini-link" onClick={() => onNavigate("warehouse")}>View warehouse</button></div>{risks.length ? <div className="risk-list">{risks.slice(0,4).map((item) => <div className="risk-item" key={item.id}><span className={`day-badge${item.days >= 14 ? " critical" : ""}`}>{item.days}D</span><span className="risk-copy"><strong>{item.item}</strong><span>{item.id} · {item.destination}</span></span><span className="risk-status">{item.days >= 14 ? "CHARGE APPLIES" : `${14 - item.days} DAYS LEFT`}</span></div>)}</div> : <div className="empty-panel">No at-risk warehouse items.</div>}</article>
        <article className="panel"><div className="panel-head"><div><h3 className="panel-title">Customer Source</h3><p className="panel-subtitle">Request volume by acquisition channel</p></div></div>{requests.length ? <div className="channel-grid"><div className="donut solid-donut"><span><strong>{requests.length}</strong><small>customers</small></span></div><div className="channel-list">{channels.map((item) => <div className="channel-row" key={item.name}><i className="channel-swatch" style={{background:item.color}}/><span>{item.name}</span><strong>{item.pct.toFixed(0)}%</strong></div>)}</div></div> : <div className="empty-panel">No customer data yet.</div>}</article>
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
  const [syncConflict, setSyncConflict] = useState(false);
  const revisionRef = useRef(0);
  const lastSavedRef = useRef("");
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const dataRef = useRef(data);
  dataRef.current = data;
  const manualSavingRef = useRef(false);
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
      try {
        const response = await fetch("/api/data", { cache:"no-store" });
        if (!response.ok) throw new Error("Shared data unavailable");
        const result = await response.json() as { data: AppData; empty: boolean; revision:number };
        if (cancelled) return;
        revisionRef.current = result.revision ?? 0;
        const loaded = {...EMPTY_DATA, ...(result.data ?? EMPTY_DATA), audit:result.data?.audit ?? []};
        setData(loaded);
        lastSavedRef.current = JSON.stringify(loaded);
        setSyncStatus("Shared data is up to date");
      } catch {
        if (!cancelled) setSyncStatus("Shared data unavailable — no changes can be saved");
      } finally { if (!cancelled) setHydrated(true); }
    };
    void load();
    return () => { cancelled = true; };
  }, [role]);

  useEffect(() => {
    if (!hydrated || !role || syncConflict || manualSavingRef.current || blockedSaveRef.current) return;
    const serialized = JSON.stringify(data);
    if (serialized === lastSavedRef.current) return;
    const timer = window.setTimeout(() => {
      const saveSnapshot = async () => {
        if (blockedSaveRef.current) return;
        if (serialized === lastSavedRef.current) return;
        try {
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
          } else { blockedSaveRef.current = true; setSyncConflict(true); setSyncStatus("Save failed — reload latest data"); }
        } catch { blockedSaveRef.current = true; setSyncConflict(true); setSyncStatus("Save not confirmed — reload latest data"); }
      };
      saveQueueRef.current = saveQueueRef.current.then(saveSnapshot, saveSnapshot);
    }, 450);
    saveTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [data, hydrated, role, syncConflict]);

  const canSeeAllTasks = Boolean(role && ["Admin","Marketing","KAM","Executive"].includes(role));
  const visibleTasks = role ? (canSeeAllTasks ? data.tasks : data.tasks.filter((task) => task.role === role)) : [];
  const visibleTaskCount = taskQueueCount(visibleTasks, data.warehouse, canSeeAllTasks || role === "OPT");
  const pendingRequestCount = role === "LS"
    ? data.requests.filter((item) => item.status === "Pending LS Review").length
    : role === "Sales"
      ? data.requests.filter((item) => item.status === "Need More Info").length
      : role === "Admin"
        ? data.requests.filter((item) => ["Pending LS Review","Need More Info"].includes(item.status)).length
        : 0;
  const pendingQuoteCount = data.quotes.filter((item) => ["Draft","Pending Head KAM","Approved","Sent to Customer"].includes(item.status)).length;
  const allNavItems: Array<{ id: NavId; label: string; count?: number; roles?: UserRole[] }> = [
    { id: "dashboard", label: "Executive Dashboard", roles:["Admin","Marketing","Executive"] },
    { id: "tasks", label: "Task Center", count: visibleTaskCount, roles:["Admin","Marketing","Executive","LS","KAM","Head KAM","FA","OPT"] },
    { id: "requests", label: "Customer Requests", count: pendingRequestCount, roles:["Admin","Sales","LS","KAM","Head KAM"] },
    { id: "quotations", label: "Quotations", count: pendingQuoteCount, roles:["Admin","KAM","Head KAM","FA"] },
    { id: "warehouse", label: "Warehouse Aging", count: data.warehouse.filter((item) => item.status !== "Shipped").length, roles:["Admin","KAM","OPT"] },
    { id: "orders", label: "Order Center", roles:["Admin","Marketing","Executive","Sales","LS","KAM","Head KAM","FA","OPT"] },
    { id: "documents", label: "Document Archive", roles:["Admin","KAM","FA"] },
    { id: "reports", label: "FA Reconciliation", roles:["Admin","FA"] },
    { id: "rawData", label: "Raw Data", roles:["Admin","FA"] },
    { id: "users", label: "User Management", roles:["Admin"] },
    { id: "prices", label: "Price Master", roles:["Admin"] },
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
      ...data.requests.filter((item) => `${item.id} ${item.customerId ?? ""} ${item.customer} ${item.destination}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:`${item.customerId ? `${item.customerId} · ` : ""}${item.customer}`, target:"requests" as NavId})),
      ...data.quotes.filter((item) => `${item.id} ${item.customer}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:item.customer, target:"quotations" as NavId})),
      ...data.warehouse.filter((item) => `${item.id} ${item.customer} ${item.item}`.toLowerCase().includes(query)).map((item) => ({label:item.id, detail:item.item, target:"warehouse" as NavId})),
    ].slice(0,6);
  }, [data, search]);

  if (!role) return <main className="access-screen"><section><img src="/rnp-logo-clean.png" alt="RNP Express"/><p className="eyebrow">RNP Buying Workspace</p><h1>{accountError ? "Account access required" : "Checking your account…"}</h1><p>{accountError || "Please wait while we load your assigned role."}</p><strong>{authenticatedUser.email}</strong>{accountError ? <><p>Ask an Admin to add this email in User Management.</p><form method="post" action="/logout"><input type="hidden" name="_token" value={document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')?.content ?? ''}/><button className="primary-button" type="submit">Sign in with another email</button></form></> : null}</section></main>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand-lockup"><span className="brand-copy"><strong>RNP BUYING</strong><span>Workspace</span></span></div>
      <p className="nav-label">Workspace</p>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map((item) => <button key={item.id} className={`nav-button${active === item.id ? " active" : ""}`} onClick={() => setActive(item.id)} title={item.label}><Icon name={item.id}/><span>{item.label}</span>{item.count ? <i className="nav-count">{item.count}</i> : null}</button>)}</nav>
      <div className="sidebar-footer"><div className="role-chip"><span className="avatar">{accountName.slice(0,2).toUpperCase()}</span><span><strong>{accountName}</strong><span>{role}</span></span></div><form method="post" action="/logout"><input type="hidden" name="_token" value={document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')?.content ?? ''}/><button className="reset-button" type="submit">Sign out</button></form></div>
    </aside>
    <main className="main-area">
      {syncConflict ? <div className="demo-strip"><strong>Save requires attention:</strong><span>A save was not confirmed or newer data is available. Reload before continuing.</span><button className="mini-link" onClick={() => window.location.reload()}>Reload latest data</button></div> : null}
      <header className="topbar"><div className="page-heading"><h1>{title}</h1><p>{syncStatus} · Viewing as {role}</p></div><div className="top-actions"><label className="search-box"><Icon name="search"/><input placeholder="Search customers, quotations or goods" aria-label="Global search" value={search} onChange={(event) => setSearch(event.target.value)}/></label>{search ? <div className="search-popover"><strong>Search results</strong>{searchResults.length ? searchResults.map((item) => <button key={`${item.target}-${item.label}`} onClick={() => { setActive(item.target); setSearch(""); }}><span>{item.label}</span><small>{item.detail}</small></button>) : <p>No matching records.</p>}</div> : null}<button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications((value) => !value)}><Icon name="bell"/></button>{showNotifications ? <div className="notification-popover"><strong>Items requiring action</strong><button onClick={() => { setActive("tasks"); setShowNotifications(false); }}>{visibleTaskCount} open tasks<span>Open Task Center →</span></button><button onClick={() => { setActive("warehouse"); setShowNotifications(false); }}>{storageRisk} storage-risk items<span>Open Warehouse →</span></button></div> : null}</div></header>
      <div className="content">{active === "dashboard" ? <Dashboard data={data} onNavigate={setActive}/> : <OperationsModule active={active} data={data} setData={setData} role={role} currentUserName={accountName} onCommitShipment={commitShipment} onReturnToTasks={() => setActive("tasks")}/>}</div>
    </main>
  </div>;
}
