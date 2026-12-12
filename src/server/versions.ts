import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { versionInput } from "./inputs";
import { db } from "@/db";
import { versions } from "@/db/schema";
import { requireEditor, type Member } from "./access";
import { addVersion } from "./builder";

export async function versionsPage(member: Member, projectId: string) {
  const { project, role } = await requireEditor(member, projectId);
  const rows = await db
    .select({
      id: versions.id,
      number: versions.number,
      note: versions.note,
      authorEmail: versions.authorEmail,
      createdAt: versions.createdAt,
    })
    .from(versions)
    .where(eq(versions.projectId, projectId))
    .orderBy(desc(versions.number));
  return {
    id: project.id,
    name: project.name,
    role,
    currentVersionId: project.currentVersionId,
    publishedVersionId: project.publishedVersionId,
    versions: rows,
  };
}


async function versionOf(projectId: string, versionId: string) {
  const [v] = await db
    .select()
    .from(versions)
    .where(and(eq(versions.id, versionId), eq(versions.projectId, projectId)));
  if (!v) throw new Error("Version not found");
  return v;
}

export async function versionHtml(
  member: Member,
  { projectId, versionId }: z.infer<typeof versionInput>,
) {
  await requireEditor(member, projectId);
  const v = await versionOf(projectId, versionId);
  return { number: v.number, html: v.html };
}

/** A restore copies the old version into a new current one; nothing is deleted. */
export async function restoreVersion(
  member: Member,
  { projectId, versionId }: z.infer<typeof versionInput>,
) {
  await requireEditor(member, projectId);
  const v = await versionOf(projectId, versionId);
  const number = await addVersion(projectId, {
    html: v.html,
    note: `Restored version ${v.number}`,
    authorEmail: member.email,
  });
  return { number };
}
