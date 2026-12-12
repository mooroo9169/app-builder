import { and, desc, eq, inArray, isNotNull, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { publishInput, collaboratorInput } from "./inputs";
import { env } from "cloudflare:workers";
import { db } from "@/db";
import {
  appTables,
  collaborators,
  files,
  messages,
  projects,
  records,
  users,
  versions,
} from "@/db/schema";
import {
  NotFoundError,
  accessTo,
  requireOwner,
  type Member,
  type Role,
} from "./access";


export interface ProjectSummary {
  id: string;
  name: string;
  ownerEmail: string;
  updatedAt: string;
  published: boolean;
}

const summary = {
  id: projects.id,
  name: projects.name,
  ownerEmail: sql<string>`coalesce(${users.email}, '')`,
  updatedAt: projects.updatedAt,
  published: sql<boolean>`${projects.slug} is not null`,
};

export async function listProjects(member: Member) {
  const base = () =>
    db
      .select(summary)
      .from(projects)
      .leftJoin(users, eq(users.id, projects.ownerId));
  const owned = await base()
    .where(eq(projects.ownerId, member.id))
    .orderBy(desc(projects.updatedAt));
  const sharedIds = member.email
    ? (
        await db
          .select({ id: collaborators.projectId })
          .from(collaborators)
          .where(eq(collaborators.email, member.email))
      ).map((r) => r.id)
    : [];
  const shared = sharedIds.length
    ? await base()
        .where(and(inArray(projects.id, sharedIds), ne(projects.ownerId, member.id)))
        .orderBy(desc(projects.updatedAt))
    : [];
  const others = member.admin
    ? await base()
        .where(
          and(
            ne(projects.ownerId, member.id),
            sharedIds.length ? notInArray(projects.id, sharedIds) : undefined,
          ),
        )
        .orderBy(desc(projects.updatedAt))
    : null;
  return { owned: fix(owned), shared: fix(shared), others: others && fix(others) };
}

function fix(rows: ProjectSummary[]): ProjectSummary[] {
  return rows.map((r) => ({ ...r, published: Boolean(r.published) }));
}


/** A first name for the project, from the first words of the prompt. */
function nameFromPrompt(prompt: string): string {
  const words = prompt
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(an?|the)\s+/i, "")
    .split(" ")
    .slice(0, 6)
    .join(" ")
    .replace(/[.,;:!?]+$/, "");
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 60) || "Untitled app";
}

export async function createProject(member: Member, prompt: string) {
  const id = crypto.randomUUID();
  await db
    .insert(projects)
    .values({ id, ownerId: member.id, name: nameFromPrompt(prompt) });
  return { id };
}

export async function touch(projectId: string) {
  await db
    .update(projects)
    .set({ updatedAt: sql`(current_timestamp)` })
    .where(eq(projects.id, projectId));
}

// --- Settings: publishing and collaborators ---

export async function projectSettings(member: Member, projectId: string) {
  const access = await accessTo(member, projectId);
  if (!access) return null;
  const { project, role } = access;
  const [owner] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, project.ownerId));
  const people = await db
    .select({ email: collaborators.email, addedAt: collaborators.addedAt })
    .from(collaborators)
    .where(eq(collaborators.projectId, projectId))
    .orderBy(collaborators.addedAt);
  const numberOf = async (versionId: string | null) => {
    if (!versionId) return null;
    const [v] = await db
      .select({ number: versions.number })
      .from(versions)
      .where(eq(versions.id, versionId));
    return v?.number ?? null;
  };
  return {
    id: project.id,
    name: project.name,
    role: role as Role,
    ownerEmail: owner?.email ?? "",
    slug: project.slug,
    publishedAt: project.publishedAt,
    publishedVersion: await numberOf(project.publishedVersionId),
    currentVersion: await numberOf(project.currentVersionId),
    collaborators: people,
  };
}



export async function publish(
  member: Member,
  { projectId, slug }: z.infer<typeof publishInput>,
) {
  const { project } = await requireOwner(member, projectId);
  if (!project.currentVersionId) {
    throw new Error("Build the app before publishing it");
  }
  const [taken] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.slug, slug), ne(projects.id, projectId)));
  if (taken) throw new Error("That link is taken. Pick another.");
  try {
    await db
      .update(projects)
      .set({
        slug,
        publishedVersionId: project.currentVersionId,
        publishedAt: sql`(current_timestamp)`,
      })
      .where(eq(projects.id, projectId));
  } catch {
    throw new Error("That link is taken. Pick another.");
  }
  return { slug };
}

export async function unpublish(member: Member, projectId: string) {
  await requireOwner(member, projectId);
  await db
    .update(projects)
    .set({ slug: null, publishedVersionId: null, publishedAt: null })
    .where(eq(projects.id, projectId));
}


export async function addCollaborator(
  member: Member,
  { projectId, email }: z.infer<typeof collaboratorInput>,
) {
  await requireOwner(member, projectId);
  if (email === member.email) throw new Error("You already own this project");
  await db
    .insert(collaborators)
    .values({ projectId, email })
    .onConflictDoNothing();
}

export async function removeCollaborator(
  member: Member,
  { projectId, email }: z.infer<typeof collaboratorInput>,
) {
  await requireOwner(member, projectId);
  await db
    .delete(collaborators)
    .where(and(eq(collaborators.projectId, projectId), eq(collaborators.email, email)));
}

/** Emails of members who have opened the app, for picking an editor. */
export async function knownEmails(member: Member) {
  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(and(ne(users.id, member.id), isNotNull(users.email)))
    .orderBy(users.email)
    .limit(200);
  return rows.map((r) => r.email).filter(Boolean);
}

/** The owner or an admin deletes a project with everything in it. */
export async function deleteProject(member: Member, projectId: string) {
  const access = await accessTo(member, projectId);
  if (!access) throw new NotFoundError();
  if (access.role !== "owner" && !member.admin) {
    throw new Error("Only the project's owner can do that");
  }
  const stored = await db
    .select({ id: files.id })
    .from(files)
    .where(eq(files.projectId, projectId));
  await db.batch([
    db.delete(records).where(eq(records.projectId, projectId)),
    db.delete(appTables).where(eq(appTables.projectId, projectId)),
    db.delete(messages).where(eq(messages.projectId, projectId)),
    db.delete(versions).where(eq(versions.projectId, projectId)),
    db.delete(collaborators).where(eq(collaborators.projectId, projectId)),
    db.delete(files).where(eq(files.projectId, projectId)),
    db.delete(projects).where(eq(projects.id, projectId)),
  ]);
  for (let i = 0; i < stored.length; i += 1000) {
    await env.files.delete(stored.slice(i, i + 1000).map((f) => f.id));
  }
}
