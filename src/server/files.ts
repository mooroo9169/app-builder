import { eq } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { db } from "@/db";
import { files } from "@/db/schema";
import { accessTo, type Member } from "./access";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Stores an upload for a project the member can edit; null when they can't. */
export async function uploadFile(member: Member, projectId: string, file: File) {
  if (!(await accessTo(member, projectId))) return null;
  if (file.size > MAX_FILE_BYTES) throw new RangeError("Files can be up to 25 MB");
  const id = crypto.randomUUID();
  const contentType = file.type || "application/octet-stream";
  await env.files.put(id, file.stream(), { httpMetadata: { contentType } });
  await db.insert(files).values({
    id,
    projectId,
    name: file.name.slice(0, 200) || "file",
    contentType,
    size: file.size,
    createdBy: member.email,
  });
  return { id, name: file.name };
}

export async function memberFile(member: Member, fileId: string) {
  const [file] = await db.select().from(files).where(eq(files.id, fileId));
  if (!file || !(await accessTo(member, file.projectId))) return null;
  return file;
}

/** The stored bytes as a download that never runs as a page on this origin. */
export async function fileResponse(file: typeof files.$inferSelect) {
  const object = await env.files.get(file.id);
  if (!object) return new Response("Not found", { status: 404 });
  const safeName = file.name.replace(/["\\\r\n]/g, "_");
  const inline = /^(image\/(png|jpeg|gif|webp)|text\/plain|application\/pdf)$/.test(file.contentType);
  return new Response(object.body, {
    headers: {
      "content-type": inline ? file.contentType : "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`,
      "content-security-policy": "sandbox",
      "cache-control": "private, max-age=300",
    },
  });
}
