import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(current_timestamp)`);

/** Members who have opened the app, keyed by the Gateway's user id. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: createdAt(),
});

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    currentVersionId: text("current_version_id"),
    slug: text("slug"),
    publishedVersionId: text("published_version_id"),
    publishedAt: text("published_at"),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index("projects_owner").on(t.ownerId),
    uniqueIndex("projects_slug").on(t.slug),
  ],
);

/** Members the owner has added as editors, by their Gateway email. */
export const collaborators = sqliteTable(
  "collaborators",
  {
    projectId: text("project_id").notNull(),
    email: text("email").notNull(),
    addedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.email] }),
    index("collaborators_email").on(t.email),
  ],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    seq: integer("seq").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    mode: text("mode", { enum: ["build", "discuss"] }).notNull(),
    content: text("content").notNull(),
    authorEmail: text("author_email"),
    versionNumber: integer("version_number"),
    createdAt: createdAt(),
  },
  (t) => [index("messages_project").on(t.projectId, t.seq)],
);

export const versions = sqliteTable(
  "versions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    number: integer("number").notNull(),
    html: text("html").notNull(),
    note: text("note").notNull(),
    authorEmail: text("author_email").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("versions_project_number").on(t.projectId, t.number)],
);

export const appTables = sqliteTable(
  "app_tables",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    /** JSON: Field[] (src/server/fields.ts). */
    fields: text("fields").notNull(),
    publicRead: integer("public_read", { mode: "boolean" })
      .notNull()
      .default(false),
    publicCreate: integer("public_create", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("app_tables_project_name").on(t.projectId, t.name)],
);

export const records = sqliteTable(
  "records",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    tableId: text("table_id").notNull(),
    /** JSON object of field name to value. */
    data: text("data").notNull(),
    /** A member's email, or null when a visitor of the published app made it. */
    createdBy: text("created_by"),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index("records_table").on(t.tableId, t.createdAt)],
);

/** Files in R2 (binding `files`), keyed by id. */
export const files = sqliteTable(
  "files",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("files_project").on(t.projectId)],
);

/** App-wide facts, such as whether the last AI call found no provider set up. */
export const appState = sqliteTable("app_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: createdAt(),
});
