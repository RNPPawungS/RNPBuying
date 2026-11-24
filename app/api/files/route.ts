import { env } from "cloudflare:workers";
import { requireWorkspaceAccess } from "../../access";

async function ensureTable() {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS file_records (
    key TEXT PRIMARY KEY,
    quote_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    file_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL,
    uploaded_by TEXT
  )`).run();
}

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-120) || "document";
}

const BLOCKED_EXTENSIONS = /\.(?:html?|svg|m?js|exe|dll|bat|cmd|ps1|sh|com|msi|jar)$/i;
const ALLOWED_KINDS = new Set(["invoice", "payment-slip", "product-image", "fa-transfer-slip", "supplier-payment-slip", "supplier-document"]);
const DOCUMENT_ROLES = new Set(["Admin", "FA", "KAM"]);
const PRODUCT_IMAGE_ROLES = new Set(["Admin", "Sales", "LS", "KAM", "Head KAM"]);

export async function POST(request: Request) {
  const access = await requireWorkspaceAccess(["Admin","FA","KAM","Sales"]);
  if ("error" in access) return access.error;
  await ensureTable();
  const form = await request.formData();
  const file = form.get("file");
  const quoteId = String(form.get("quoteId") ?? "");
  const kind = String(form.get("kind") ?? "document");
  if (!(file instanceof File) || !quoteId) return Response.json({ error: "File and reference are required" }, { status: 400 });
  if (!ALLOWED_KINDS.has(kind)) return Response.json({ error: "Unsupported document category" }, { status: 400 });
  if (kind === "product-image" && !["Admin", "Sales"].includes(access.account.role)) return Response.json({ error: "Only Sales or Admin may upload product images" }, { status: 403 });
  if (kind === "fa-transfer-slip" && !["Admin","FA"].includes(access.account.role)) return Response.json({ error: "Only FA or Admin may upload transfer evidence" }, { status: 403 });
  if (kind === "supplier-payment-slip" && !["Admin","KAM"].includes(access.account.role)) return Response.json({ error: "Only KAM or Admin may upload supplier payment evidence" }, { status: 403 });
  if (kind === "supplier-document" && !["Admin","KAM"].includes(access.account.role)) return Response.json({ error: "Only KAM or Admin may upload supplier documents" }, { status: 403 });
  if (!["product-image","fa-transfer-slip","supplier-payment-slip","supplier-document"].includes(kind) && !DOCUMENT_ROLES.has(access.account.role)) return Response.json({ error: "You do not have permission to upload this document" }, { status: 403 });
  const maximumBytes = kind === "product-image" ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > maximumBytes) return Response.json({ error: `Maximum file size is ${kind === "product-image" ? 5 : 10} MB` }, { status: 400 });
  if (kind === "product-image" && !file.type.startsWith("image/")) return Response.json({ error: "Please select an image file" }, { status: 400 });
  if (BLOCKED_EXTENSIONS.test(file.name)) return Response.json({ error: "This executable or web file type is not permitted" }, { status: 400 });
  if (kind !== "product-image") {
    const state = await env.DB.prepare("SELECT payload FROM app_state WHERE id = 1").first<{payload:string}>();
    const quotes = state ? ((JSON.parse(state.payload) as {quotes?:Array<{id?:string}>}).quotes ?? []) : [];
    if (!quotes.some((quote) => quote.id === quoteId)) return Response.json({ error: "Quotation not found" }, { status: 404 });
  }
  const key = `${kind}/${safeName(quoteId)}/${crypto.randomUUID()}-${safeName(file.name)}`;
  await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type || "application/octet-stream" }, customMetadata: { quoteId, kind, fileName: file.name } });
  const uploadedAt = new Date().toISOString();
  const uploadedBy = access.account.email;
  await env.DB.prepare("INSERT INTO file_records (key, quote_id, kind, file_name, content_type, size, uploaded_at, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(key, quoteId, kind, file.name, file.type || "application/octet-stream", file.size, uploadedAt, uploadedBy).run();
  return Response.json({ key, fileName: file.name, url: `/api/files?key=${encodeURIComponent(key)}`, uploadedAt });
}

export async function GET(request: Request) {
  const access = await requireWorkspaceAccess(["Admin","FA","KAM","Sales","LS","Head KAM"]);
  if ("error" in access) return access.error;
  const fileUrl = new URL(request.url);
  const key = fileUrl.searchParams.get("key");
  if (!key) return Response.json({ error: "File key is required" }, { status: 400 });
  const record = await env.DB.prepare("SELECT key, kind FROM file_records WHERE key = ?").bind(key).first<{key:string;kind:string}>();
  if (!record) return Response.json({ error: "File not found" }, { status: 404 });
  const allowedRoles = record.kind === "product-image" ? PRODUCT_IMAGE_ROLES : DOCUMENT_ROLES;
  if (!allowedRoles.has(access.account.role)) return Response.json({ error: "You do not have permission to view this file" }, { status: 403 });
  const object = await env.BUCKET.get(key);
  if (!object) return Response.json({ error: "File not found" }, { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  const contentType = (headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const canPreviewSupplierDocument = record.kind === "supplier-document" && ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(contentType);
  const requestedPreview = fileUrl.searchParams.get("view") === "1" && canPreviewSupplierDocument;
  const disposition = record.kind === "product-image" || requestedPreview ? "inline" : "attachment";
  headers.set("content-disposition", `${disposition}; filename="${(object.customMetadata?.fileName ?? "document").replaceAll('"', '')}"`);
  return new Response(object.body, { headers });
}
