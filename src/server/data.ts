import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { createTableInput, deleteTableInput, permissionsInput, saveRecordInput, deleteRecordInput } from "./inputs";
import { db } from "@/db";
import { appTables, files, projects, records } from "@/db/schema";
import { requireEditor, type Member } from "./access";
import {
  fieldsSchema,
  toIdentifier,
  validateRecord,
  type Field,
  type RecordData,
} from "./fields";
import { touch } from "./projects";

interface AppTable {
  id: string;
  name: string;
  fields: Field[];
  publicRead: boolean;
  publicCreate: boolean;
}

export interface StoredRecord {
  id: string;
  data: RecordData;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

function toTable(row: typeof appTables.$inferSelect): AppTable {
  return {
    id: row.id,
    name: row.name,
    fields: JSON.parse(row.fields) as Field[],
    publicRead: row.publicRead,
    publicCreate: row.publicCreate,
  };
}

export async function tablesOf(projectId: string): Promise<AppTable[]> {
  const rows = await db
    .select()
    .from(appTables)
    .where(eq(appTables.projectId, projectId))
    .orderBy(appTables.createdAt, appTables.name);
  return rows.map(toTable);
}

async function tableByName(projectId: string, name: string) {
  const [row] = await db
    .select()
    .from(appTables)
    .where(and(eq(appTables.projectId, projectId), eq(appTables.name, name)));
  return row ? toTable(row) : null;
}

async function tableById(projectId: string, tableId: string) {
  const [row] = await db
    .select()
    .from(appTables)
    .where(and(eq(appTables.projectId, projectId), eq(appTables.id, tableId)));
  if (!row) throw new Error("Table not found");
  return toTable(row);
}

function toRecord(row: typeof records.$inferSelect): StoredRecord {
  return {
    id: row.id,
    data: JSON.parse(row.data) as RecordData,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const RECORD_LIMIT = 2000;

async function recordsOf(tableId: string): Promise<StoredRecord[]> {
  const rows = await db
    .select()
    .from(records)
    .where(eq(records.tableId, tableId))
    .orderBy(desc(records.createdAt), desc(records.id))
    .limit(RECORD_LIMIT);
  return rows.map(toRecord);
}

/** The data page: every table, with the chosen table's records. */
export async function dataPage(
  member: Member,
  projectId: string,
  tableName: string | undefined,
) {
  await requireEditor(member, projectId);
  const tables = await tablesOf(projectId);
  const selected =
    tables.find((t) => t.name === tableName) ?? tables[0] ?? null;
  // Choices for reference fields: each target record with a readable label.
  const refs: Record<string, Array<{ id: string; label: string }>> = {};
  for (const field of selected?.fields ?? []) {
    if (field.type !== "reference" || !field.ref || refs[field.ref]) continue;
    const target = tables.find((t) => t.name === field.ref);
    if (!target) continue;
    const labelField = target.fields.find((f) => f.type === "text")?.name;
    refs[field.ref] = (await recordsOf(target.id)).map((r) => ({
      id: r.id,
      label: (labelField && typeof r.data[labelField] === "string" ? (r.data[labelField] as string) : "") || r.id,
    }));
  }
  return {
    tables,
    selected: selected?.name ?? null,
    records: selected ? await recordsOf(selected.id) : [],
    refs,
  };
}


export async function createTable(
  member: Member,
  { projectId, name, fields }: z.infer<typeof createTableInput>,
) {
  await requireEditor(member, projectId);
  if (await tableByName(projectId, name)) {
    throw new Error("A table with that name exists");
  }
  await db
    .insert(appTables)
    .values({ id: crypto.randomUUID(), projectId, name, fields: JSON.stringify(fields) });
  await touch(projectId);
  return { name };
}


export async function deleteTable(
  member: Member,
  { projectId, tableId }: z.infer<typeof deleteTableInput>,
) {
  await requireEditor(member, projectId);
  await tableById(projectId, tableId);
  await db.batch([
    db.delete(records).where(and(eq(records.tableId, tableId), eq(records.projectId, projectId))),
    db.delete(appTables).where(and(eq(appTables.id, tableId), eq(appTables.projectId, projectId))),
  ]);
}


export async function setPermissions(
  member: Member,
  { projectId, tableId, publicRead, publicCreate }: z.infer<typeof permissionsInput>,
) {
  await requireEditor(member, projectId);
  await tableById(projectId, tableId);
  await db
    .update(appTables)
    .set({ publicRead, publicCreate })
    .where(and(eq(appTables.id, tableId), eq(appTables.projectId, projectId)));
}

/** Checks file and reference values belong to this project. */
async function checkLinks(projectId: string, table: AppTable, data: RecordData) {
  for (const field of table.fields) {
    const value = data[field.name];
    if (value === null || value === undefined) continue;
    if (field.type === "file") {
      const { id } = value as { id: string };
      const [file] = await db
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.id, id), eq(files.projectId, projectId)));
      if (!file) return `${field.name}: file not found`;
    }
    if (field.type === "reference") {
      const target = field.ref ? await tableByName(projectId, field.ref) : null;
      const [row] = target
        ? await db
            .select({ id: records.id })
            .from(records)
            .where(and(eq(records.id, value as string), eq(records.tableId, target.id)))
        : [];
      if (!row) return `${field.name}: no such record in ${field.ref ?? "the table"}`;
    }
  }
  return null;
}


export async function saveRecord(
  member: Member,
  { projectId, tableId, recordId, data }: z.infer<typeof saveRecordInput>,
) {
  await requireEditor(member, projectId);
  const table = await tableById(projectId, tableId);
  const checked = validateRecord(table.fields, data);
  if (!checked.ok) throw new Error(checked.error);
  const problem = await checkLinks(projectId, table, checked.data);
  if (problem) throw new Error(problem);
  if (recordId) {
    const [row] = await db
      .select()
      .from(records)
      .where(and(eq(records.id, recordId), eq(records.tableId, tableId), eq(records.projectId, projectId)));
    if (!row) throw new Error("Record not found");
    const merged = { ...(JSON.parse(row.data) as RecordData), ...checked.data };
    await db
      .update(records)
      .set({ data: JSON.stringify(merged), updatedAt: sql`(current_timestamp)` })
      .where(eq(records.id, recordId));
    return { id: recordId };
  }
  const id = crypto.randomUUID();
  await db.insert(records).values({
    id,
    projectId,
    tableId,
    data: JSON.stringify(checked.data),
    createdBy: member.email,
  });
  return { id };
}


export async function deleteRecord(
  member: Member,
  { projectId, tableId, recordId }: z.infer<typeof deleteRecordInput>,
) {
  await requireEditor(member, projectId);
  await db
    .delete(records)
    .where(and(eq(records.id, recordId), eq(records.tableId, tableId), eq(records.projectId, projectId)));
}

// --- The generated app's data API: list and create ---

/** A record as a generated app sees it: its fields plus id and times. */
function forApp(record: StoredRecord) {
  return {
    ...record.data,
    id: record.id,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

/** For a member's preview: every table, no public permission needed. */
export async function previewCall(
  member: Member,
  projectId: string,
  op: "list" | "create",
  tableName: string,
  data: unknown,
) {
  await requireEditor(member, projectId);
  const table = await tableByName(projectId, toIdentifier(tableName));
  if (!table) throw new Error(`No table named ${tableName}`);
  if (op === "list") return (await recordsOf(table.id)).map(forApp);
  const checked = validateRecord(table.fields, data, { allowFiles: false });
  if (!checked.ok) throw new Error(checked.error);
  const problem = await checkLinks(projectId, table, checked.data);
  if (problem) throw new Error(problem);
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(records)
    .values({ id, projectId, tableId: table.id, data: JSON.stringify(checked.data), createdBy: member.email })
    .returning();
  return forApp(toRecord(row!));
}

/** The published project behind a slug, or null. */
export async function publishedProject(slug: string) {
  const [project] = await db
    .select({ id: projects.id, name: projects.name, versionId: projects.publishedVersionId })
    .from(projects)
    .where(eq(projects.slug, slug));
  return project?.versionId ? project : null;
}

type PublicResult =
  | { status: 200 | 201; body: unknown }
  | { status: 400 | 403 | 404; error: string };

/** What a visitor of a published app may do with one of its tables. */
export async function publicCall(
  slug: string,
  op: "list" | "create",
  tableName: string,
  data: unknown,
): Promise<PublicResult> {
  const project = await publishedProject(slug);
  if (!project) return { status: 404, error: "Not found" };
  const table = await tableByName(project.id, toIdentifier(tableName));
  if (!table) return { status: 404, error: "Not found" };
  if (op === "list") {
    if (!table.publicRead) return { status: 403, error: "This table is not public" };
    return { status: 200, body: { records: (await recordsOf(table.id)).map(forApp) } };
  }
  if (!table.publicCreate) return { status: 403, error: "This table does not take new records" };
  const checked = validateRecord(table.fields, data, { allowFiles: false });
  if (!checked.ok) return { status: 400, error: checked.error };
  const problem = await checkLinks(project.id, table, checked.data);
  if (problem) return { status: 400, error: problem };
  const [row] = await db
    .insert(records)
    .values({ id: crypto.randomUUID(), projectId: project.id, tableId: table.id, data: JSON.stringify(checked.data), createdBy: null })
    .returning();
  return { status: 201, body: { record: forApp(toRecord(row!)) } };
}

/** A file a visitor may fetch: one held in a public-read table of a published project. */
export async function publicFile(slug: string, fileId: string) {
  const project = await publishedProject(slug);
  if (!project) return null;
  const [file] = await db
    .select()
    .from(files)
    .where(and(eq(files.id, fileId), eq(files.projectId, project.id)));
  if (!file) return null;
  const readable = (await tablesOf(project.id)).filter(
    (t) => t.publicRead && t.fields.some((f) => f.type === "file"),
  );
  if (!readable.length) return null;
  const [used] = await db
    .select({ id: records.id })
    .from(records)
    .where(
      and(
        inArray(records.tableId, readable.map((t) => t.id)),
        sql`instr(${records.data}, ${`"id":"${fileId}"`}) > 0`,
      ),
    )
    .limit(1);
  return used ? file : null;
}
