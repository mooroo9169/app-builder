import { z } from "zod";
import { fieldsSchema, toIdentifier } from "./fields";

// Every server function's input, apart from the server code so pages and
// server functions can import them without pulling in the database.

export const projectIdInput = z.object({ projectId: z.string().min(1).max(64) });

export const createProjectInput = z.object({
  prompt: z.string().trim().min(3, "Describe the app in a few words").max(4000),
});

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

export const publishInput = projectIdInput.extend({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      SLUG_PATTERN,
      "Use 3 to 48 lowercase letters, numbers and dashes, starting and ending with a letter or number",
    ),
});

export const collaboratorInput = projectIdInput.extend({
  email: z.string().trim().toLowerCase().email("Enter an email address"),
});

export const sendMessageInput = projectIdInput.extend({
  content: z.string().trim().min(1, "Write a message").max(8000),
  mode: z.enum(["build", "discuss"]),
});

export const versionInput = projectIdInput.extend({
  versionId: z.string().min(1).max(64),
});

export const createTableInput = projectIdInput.extend({
  name: z
    .string()
    .transform(toIdentifier)
    .refine((n) => n.length > 0, "Give the table a name"),
  fields: fieldsSchema,
});

export const deleteTableInput = projectIdInput.extend({
  tableId: z.string().min(1).max(64),
});

export const permissionsInput = projectIdInput.extend({
  tableId: z.string().min(1).max(64),
  publicRead: z.boolean().optional(),
  publicCreate: z.boolean().optional(),
});

export const saveRecordInput = projectIdInput.extend({
  tableId: z.string().min(1).max(64),
  recordId: z.string().min(1).max(64).optional(),
  data: z.record(z.string(), z.unknown()),
});

export const deleteRecordInput = projectIdInput.extend({
  tableId: z.string().min(1).max(64),
  recordId: z.string().min(1).max(64),
});
