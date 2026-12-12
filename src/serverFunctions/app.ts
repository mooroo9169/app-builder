import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { z } from "zod";
import * as inputs from "@/server/inputs";
import { memberFrom, NotFoundError } from "@/server/access";
import * as builder from "@/server/builder";
import * as data from "@/server/data";
import * as projects from "@/server/projects";
import * as versions from "@/server/versions";

// Every function runs behind ensureUserMiddleware; the server checks the
// member's role in the project on each call.

/** Null for a project the member may not open, so the page shows not found. */
async function orNull<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

const parse = <S extends z.ZodType>(schema: S) => (input: unknown) => schema.parse(input) as z.infer<S>;

export const getProjects = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware]).handler(async ({ context }) => {
  const member = await memberFrom(context.user);
  return { ...(await projects.listProjects(member)), admin: member.admin };
});

export const createProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.createProjectInput))
  .handler(async ({ data: input, context }) =>
    projects.createProject(await memberFrom(context.user), input.prompt),
  );

export const getBuilder = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput))
  .handler(async ({ data: input, context }) => {
    const member = await memberFrom(context.user);
    return orNull(() => builder.builderPage(member, input.projectId));
  });

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.sendMessageInput))
  .handler(async ({ data: input, context }) =>
    builder.sendMessage(await memberFrom(context.user), input),
  );

const previewInput = inputs.projectIdInput.extend({
  op: z.enum(["list", "create"]),
  table: z.string().min(1).max(64),
  data: z.unknown().optional(),
});

export const previewData = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(previewInput))
  .handler(async ({ data: input, context }) =>
    data.previewCall(await memberFrom(context.user), input.projectId, input.op, input.table, input.data),
  );

export const getVersions = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput))
  .handler(async ({ data: input, context }) => {
    const member = await memberFrom(context.user);
    return orNull(() => versions.versionsPage(member, input.projectId));
  });

export const getVersionHtml = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.versionInput))
  .handler(async ({ data: input, context }) =>
    versions.versionHtml(await memberFrom(context.user), input),
  );

export const restoreVersion = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.versionInput))
  .handler(async ({ data: input, context }) =>
    versions.restoreVersion(await memberFrom(context.user), input),
  );

export const getData = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput.extend({ table: z.string().max(64).optional() })))
  .handler(async ({ data: input, context }) => {
    const member = await memberFrom(context.user);
    return orNull(() => data.dataPage(member, input.projectId, input.table));
  });

export const createTable = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.createTableInput))
  .handler(async ({ data: input, context }) => data.createTable(await memberFrom(context.user), input));

export const deleteTable = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.deleteTableInput))
  .handler(async ({ data: input, context }) => data.deleteTable(await memberFrom(context.user), input));

export const setPermissions = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.permissionsInput))
  .handler(async ({ data: input, context }) => data.setPermissions(await memberFrom(context.user), input));

export const saveRecord = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.saveRecordInput))
  .handler(async ({ data: input, context }) => data.saveRecord(await memberFrom(context.user), input));

export const deleteRecord = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.deleteRecordInput))
  .handler(async ({ data: input, context }) => data.deleteRecord(await memberFrom(context.user), input));

export const getSettings = createServerFn({ method: "GET" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput))
  .handler(async ({ data: input, context }) => {
    const member = await memberFrom(context.user);
    const settings = await projects.projectSettings(member, input.projectId);
    if (!settings) return null;
    return {
      ...settings,
      admin: member.admin,
      knownEmails: settings.role === "owner" ? await projects.knownEmails(member) : [],
    };
  });

export const publish = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.publishInput))
  .handler(async ({ data: input, context }) => projects.publish(await memberFrom(context.user), input));

export const unpublish = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput))
  .handler(async ({ data: input, context }) => projects.unpublish(await memberFrom(context.user), input.projectId));

export const addCollaborator = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.collaboratorInput))
  .handler(async ({ data: input, context }) => projects.addCollaborator(await memberFrom(context.user), input));

export const removeCollaborator = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.collaboratorInput))
  .handler(async ({ data: input, context }) => projects.removeCollaborator(await memberFrom(context.user), input));

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator(parse(inputs.projectIdInput))
  .handler(async ({ data: input, context }) => projects.deleteProject(await memberFrom(context.user), input.projectId));

export const checkAi = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware]).handler(() => builder.checkAi());
