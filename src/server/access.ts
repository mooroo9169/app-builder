import { and, eq } from "drizzle-orm";
import { isAdmin } from "@every-app/sdk/server";
import { db } from "@/db";
import { collaborators, projects, users } from "@/db/schema";

/** What the server knows about the member making a request. */
export interface Member {
  id: string;
  email: string;
  admin: boolean;
}

type GatewayUser = Parameters<typeof isAdmin>[0] & {
  id: string;
  email?: string | null;
};

/** The member, recorded on first sight with the email the Gateway verified. */
export async function memberFrom(user: GatewayUser): Promise<Member> {
  const email = (user.email ?? "").toLowerCase();
  await db
    .insert(users)
    .values({ id: user.id, email })
    .onConflictDoUpdate({ target: users.id, set: { email } });
  return { id: user.id, email, admin: isAdmin(user) };
}

export type Role = "owner" | "editor" | "admin";
type Project = typeof projects.$inferSelect;

export class NotFoundError extends Error {
  constructor(message = "Project not found") {
    super(message);
  }
}

/**
 * The project and the member's role in it, or null when the member may not
 * see it. Admins see every project.
 */
export async function accessTo(
  member: Member,
  projectId: string,
): Promise<{ project: Project; role: Role } | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!project) return null;
  if (project.ownerId === member.id) return { project, role: "owner" };
  const [shared] = await db
    .select({ email: collaborators.email })
    .from(collaborators)
    .where(
      and(
        eq(collaborators.projectId, projectId),
        eq(collaborators.email, member.email),
      ),
    );
  if (shared && member.email) return { project, role: "editor" };
  if (member.admin) return { project, role: "admin" };
  return null;
}

/** Owner, editor or admin: may chat, edit data and restore versions. */
export async function requireEditor(member: Member, projectId: string) {
  const access = await accessTo(member, projectId);
  if (!access) throw new NotFoundError();
  return access;
}

/** Only the owner shares, publishes and unpublishes. */
export async function requireOwner(member: Member, projectId: string) {
  const access = await requireEditor(member, projectId);
  if (access.role !== "owner") {
    throw new Error("Only the project's owner can do that");
  }
  return access;
}
