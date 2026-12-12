import { and, asc, desc, eq, max, sql } from "drizzle-orm";
import { z } from "zod";
import { sendMessageInput } from "./inputs";
import { env } from "cloudflare:workers";
import {
  aiBaseUrl,
  ConfigurationError,
  createGatewayFetch,
  gatewayRefusal,
  refusalFromError,
} from "@every-app/sdk/server";
import { db } from "@/db";
import { appState, appTables, messages, projects, versions } from "@/db/schema";
import { requireEditor, type Member } from "./access";
import { fieldSchema, toIdentifier } from "./fields";
import { touch } from "./projects";
import { tablesOf } from "./data";

/** The model that writes apps, through the Gateway's OpenRouter key. */
const MODEL = "anthropic/claude-sonnet-4.5";
const HISTORY = 16;

export async function builderPage(member: Member, projectId: string) {
  const { project, role } = await requireEditor(member, projectId);
  const chat = await db
    .select({
      id: messages.id,
      role: messages.role,
      mode: messages.mode,
      content: messages.content,
      authorEmail: messages.authorEmail,
      versionNumber: messages.versionNumber,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.projectId, projectId))
    .orderBy(asc(messages.seq));
  const current = await currentVersion(project.currentVersionId);
  return {
    id: project.id,
    name: project.name,
    role,
    aiOff: await aiOffState(),
    messages: chat,
    version: current ? { number: current.number, html: current.html } : null,
  };
}

async function currentVersion(versionId: string | null) {
  if (!versionId) return null;
  const [v] = await db.select().from(versions).where(eq(versions.id, versionId));
  return v ?? null;
}


const aiTable = z.object({
  name: z.string().transform(toIdentifier),
  publicRead: z.boolean().optional(),
  publicCreate: z.boolean().optional(),
  fields: z.array(fieldSchema.catch(null as never)).transform((f) => f.filter(Boolean)),
});

const aiBuild = z.object({
  name: z.string().trim().max(60).optional(),
  reply: z.string().trim().default("Done."),
  note: z.string().trim().max(120).optional(),
  html: z.string().min(20).max(400_000),
  tables: z.array(aiTable).max(20).default([]),
});

type SendResult =
  | { ok: true }
  | { ok: false; aiOff: true; setup: string | null }
  | { ok: false; aiOff: false; error: string };

/**
 * Sends the member's message to the model. Build mode stores a new version
 * and the tables the app needs; discuss mode stores only the answer.
 */
export async function sendMessage(
  member: Member,
  { projectId, content, mode }: z.infer<typeof sendMessageInput>,
): Promise<SendResult> {
  const { project } = await requireEditor(member, projectId);
  const current = await currentVersion(project.currentVersionId);
  const tables = await tablesOf(projectId);
  const history = (
    await db
      .select({ role: messages.role, content: messages.content })
      .from(messages)
      .where(eq(messages.projectId, projectId))
      .orderBy(desc(messages.seq))
      .limit(HISTORY)
  ).reverse();

  const system = mode === "build" ? buildPrompt(current?.html, tables) : discussPrompt(current?.html, tables);
  const call = await callModel([
    { role: "system", content: system },
    ...history,
    { role: "user", content },
  ], mode === "build");
  if (!call.ok) {
    if (call.aiOff) {
      await setAiOff(call.setup ?? false);
      // The message is kept, so nothing typed is lost.
      await appendMessages(projectId, [
        { role: "user", mode, content, authorEmail: member.email, versionNumber: null },
      ]);
      await touch(projectId);
    }
    return call;
  }
  await setAiOff(null);

  let reply = call.text.trim();
  let versionNumber: number | null = null;
  if (mode === "build") {
    const parsed = aiBuild.safeParse(parseJson(call.text));
    if (!parsed.success) {
      return { ok: false, aiOff: false, error: "The AI's answer couldn't be used. Try again or rephrase." };
    }
    const build = parsed.data;
    reply = build.reply;
    versionNumber = await addVersion(projectId, {
      html: build.html,
      note: build.note || content.slice(0, 80),
      authorEmail: member.email,
    });
    await mergeTables(projectId, build.tables);
    if (!current && build.name) {
      await db.update(projects).set({ name: build.name }).where(eq(projects.id, projectId));
    }
  }
  await appendMessages(projectId, [
    { role: "user", mode, content, authorEmail: member.email, versionNumber: null },
    { role: "assistant", mode, content: reply || "Done.", authorEmail: null, versionNumber },
  ]);
  await touch(projectId);
  return { ok: true };
}

async function appendMessages(
  projectId: string,
  rows: Array<Pick<typeof messages.$inferInsert, "role" | "mode" | "content" | "authorEmail" | "versionNumber">>,
) {
  const [last] = await db
    .select({ seq: max(messages.seq) })
    .from(messages)
    .where(eq(messages.projectId, projectId));
  let seq = last?.seq ?? 0;
  await db.insert(messages).values(
    rows.map((row) => ({ ...row, id: crypto.randomUUID(), projectId, seq: ++seq })),
  );
}

/** Adds a version and makes it current; returns its number. */
export async function addVersion(
  projectId: string,
  { html, note, authorEmail }: { html: string; note: string; authorEmail: string },
) {
  const [last] = await db
    .select({ number: max(versions.number) })
    .from(versions)
    .where(eq(versions.projectId, projectId));
  const number = (last?.number ?? 0) + 1;
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(versions).values({ id, projectId, number, html, note, authorEmail }),
    db.update(projects).set({ currentVersionId: id, updatedAt: sql`(current_timestamp)` }).where(eq(projects.id, projectId)),
  ]);
  return number;
}

/** New tables are created; existing tables gain new fields and keep their data. */
async function mergeTables(projectId: string, wanted: z.infer<typeof aiTable>[]) {
  const existing = new Map((await tablesOf(projectId)).map((t) => [t.name, t]));
  for (const table of wanted) {
    if (!table.name || !table.fields.length) continue;
    const fields = table.fields.filter(
      (f, i, all) => all.findIndex((g) => g.name === f.name) === i,
    );
    const found = existing.get(table.name);
    if (!found) {
      await db.insert(appTables).values({
        id: crypto.randomUUID(),
        projectId,
        name: table.name,
        fields: JSON.stringify(fields),
        publicRead: table.publicRead ?? false,
        publicCreate: table.publicCreate ?? false,
      }).onConflictDoNothing();
      continue;
    }
    const names = new Set(found.fields.map((f) => f.name));
    const added = fields.filter((f) => !names.has(f.name));
    if (added.length) {
      await db
        .update(appTables)
        .set({ fields: JSON.stringify([...found.fields, ...added]) })
        .where(and(eq(appTables.id, found.id), eq(appTables.projectId, projectId)));
    }
  }
}

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

async function callModel(
  chat: ChatMessage[],
  json: boolean,
  maxTokens = 16000,
): Promise<{ ok: true; text: string } | Exclude<SendResult, { ok: true }>> {
  let response: Response;
  try {
    const gatewayFetch = createGatewayFetch({ env });
    response = await gatewayFetch(`${aiBaseUrl("openrouter")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: chat,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
  } catch (error) {
    const refusal = refusalFromError(error);
    if (refusal || error instanceof ConfigurationError) {
      return { ok: false, aiOff: true, setup: refusal?.setup ?? null };
    }
    throw error;
  }
  if (!response.ok) {
    const refusal = await gatewayRefusal(response.clone());
    if (refusal && /not_configured|not_allowed/.test(refusal.code)) {
      return { ok: false, aiOff: true, setup: refusal.setup ?? null };
    }
    return {
      ok: false,
      aiOff: false,
      error: refusal?.message ?? `The AI didn't answer (${response.status}). Try again.`,
    };
  }
  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = body.choices?.[0]?.message?.content ?? "";
  if (!text) return { ok: false, aiOff: false, error: "The AI sent an empty answer. Try again." };
  return { ok: true, text };
}

function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function describeTables(tables: Awaited<ReturnType<typeof tablesOf>>) {
  if (!tables.length) return "No tables yet.";
  return tables
    .map(
      (t) =>
        `- ${t.name} (public read: ${t.publicRead}, public create: ${t.publicCreate}): ` +
        t.fields.map((f) => `${f.name}:${f.type}${f.ref ? `->${f.ref}` : ""}`).join(", "),
    )
    .join("\n");
}

const DATA_API = `The page has a global \`appData\` object for storage:
- \`await appData.list("table")\` returns an array of records, newest first. Each record has its fields plus \`id\`, \`created_at\` and \`updated_at\`.
- \`await appData.create("table", { field: value })\` stores a record and returns it.
Both reject with an Error when refused. There is no update or delete. Do not use localStorage for app data, and do not load scripts or styles from other sites.`;

function buildPrompt(html: string | undefined, tables: Awaited<ReturnType<typeof tablesOf>>) {
  return `You build small single-page web apps. Answer with one JSON object and nothing else:
{"name": short app name, "reply": one or two sentences to the user about what you did, "note": a short summary of the change (under 60 characters), "html": the complete app as one HTML document with inline CSS and JS, "tables": [{"name": "snake_case", "publicRead": boolean, "publicCreate": boolean, "fields": [{"name": "snake_case", "type": "text|number|boolean|date|json|reference", "ref": "table name, for reference only"}]}]}
List every table the app uses. Set publicRead and publicCreate to what visitors of the published app need.
${DATA_API}
Make the app responsive, accessible and finished, with real labels and no placeholder text.

Current tables:
${describeTables(tables)}

Current app:
${html ?? "(none yet)"}`;
}

function discussPrompt(html: string | undefined, tables: Awaited<ReturnType<typeof tablesOf>>) {
  return `You help someone plan a small web app. Answer their question or suggest a plan in plain prose. Do not write the app now and do not return code unless asked for a short example.

Current tables:
${describeTables(tables)}

Current app:
${html ?? "(none yet)"}`;
}

const AI_OFF = "ai_off";

/** Set when the Gateway said no provider is set up; null once a call works. */
async function aiOffState(): Promise<{ setup: string | null } | null> {
  const [row] = await db.select().from(appState).where(eq(appState.key, AI_OFF));
  return row ? (JSON.parse(row.value) as { setup: string | null }) : null;
}

async function setAiOff(setup: string | null | false) {
  if (setup === null) {
    await db.delete(appState).where(eq(appState.key, AI_OFF));
    return;
  }
  const value = JSON.stringify({ setup: setup || null });
  await db
    .insert(appState)
    .values({ key: AI_OFF, value })
    .onConflictDoUpdate({ target: appState.key, set: { value, updatedAt: sql`(current_timestamp)` } });
}

/** Checks again whether AI works, with the smallest possible call. */
export async function checkAi(): Promise<{ aiOff: boolean }> {
  const call = await callModel([{ role: "user", content: "Reply with OK." }], false, 1);
  if (call.ok) {
    await setAiOff(null);
    return { aiOff: false };
  }
  if (call.aiOff) {
    await setAiOff(call.setup ?? false);
    return { aiOff: true };
  }
  return { aiOff: false };
}
