import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const appState = sqliteTable("app_state", {
  id: integer("id").primaryKey(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by"),
});

export const appStateBackups = sqliteTable("app_state_backups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
});

export const fileRecords = sqliteTable("file_records", {
  key: text("key").primaryKey(),
  quoteId: text("quote_id").notNull(),
  kind: text("kind").notNull(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  uploadedAt: text("uploaded_at").notNull(),
  uploadedBy: text("uploaded_by"),
});

export const users = sqliteTable("users", {
  workflowName: text("workflow_name"),
  email: text("email").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
});

export const auditRecords = sqliteTable("audit_records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ref: text("ref").notNull(),
  entityType: text("entity_type").notNull(),
  action: text("action").notNull(),
  details: text("details").notNull(),
  actor: text("actor").notNull(),
  actorRole: text("actor_role").notNull(),
  createdAt: text("created_at").notNull(),
});
