import { z } from "zod";

export const FIELD_TYPES = [
  "text",
  "number",
  "boolean",
  "date",
  "file",
  "reference",
  "json",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface Field {
  name: string;
  type: FieldType;
  /** For `reference`: the name of the table it points at. */
  ref?: string;
}

export interface FileValue {
  id: string;
  name: string;
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type RecordData = { [key: string]: JsonValue };

/** Lowercase words joined by underscores: `Meeting Notes` → `meeting_notes`. */
export function toIdentifier(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

const RESERVED = new Set(["id", "created_at", "created_by", "updated_at"]);

export const fieldSchema = z.object({
  name: z
    .string()
    .transform(toIdentifier)
    .refine((name) => name.length > 0, "Give each field a name")
    .refine((name) => !RESERVED.has(name), "That field name is reserved"),
  type: z.enum(FIELD_TYPES),
  ref: z.string().transform(toIdentifier).optional(),
});

export const fieldsSchema = z
  .array(fieldSchema)
  .min(1, "Add at least one field")
  .max(40)
  .refine(
    (fields) => new Set(fields.map((f) => f.name)).size === fields.length,
    "Field names must be different",
  );

type Validated =
  | { ok: true; data: RecordData }
  | { ok: false; error: string };

/**
 * Checks `input` against the table's fields and returns the stored form.
 * Unknown fields are refused. Empty values are stored as null. Visitors of a
 * published app (`allowFiles: false`) can't set file fields.
 */
export function validateRecord(
  fields: Field[],
  input: unknown,
  { allowFiles = true }: { allowFiles?: boolean } = {},
): Validated {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Send an object of field values" };
  }
  const byName = new Map(fields.map((f) => [f.name, f]));
  const data: RecordData = {};
  for (const [key, raw] of Object.entries(input as RecordData)) {
    const field = byName.get(key);
    if (!field) return { ok: false, error: `Unknown field: ${key}` };
    if (raw === null || raw === undefined || raw === "") {
      data[key] = null;
      continue;
    }
    const value = coerce(field, raw, allowFiles);
    if (value === INVALID) {
      return { ok: false, error: `${key} must be ${describe(field.type)}` };
    }
    data[key] = value as JsonValue;
  }
  return { ok: true, data };
}

const INVALID = Symbol("invalid");

function coerce(
  field: Field,
  raw: unknown,
  allowFiles: boolean,
): unknown | typeof INVALID {
  switch (field.type) {
    case "text":
      return typeof raw === "string" && raw.length <= 10_000
        ? raw
        : typeof raw === "number"
          ? String(raw)
          : INVALID;
    case "number": {
      const n = typeof raw === "string" ? Number(raw.trim()) : raw;
      return typeof n === "number" && Number.isFinite(n) ? n : INVALID;
    }
    case "boolean":
      if (typeof raw === "boolean") return raw;
      if (raw === "true") return true;
      if (raw === "false") return false;
      return INVALID;
    case "date":
      return typeof raw === "string" &&
        /^\d{4}-\d{2}-\d{2}/.test(raw) &&
        !Number.isNaN(Date.parse(raw))
        ? raw.slice(0, 32)
        : INVALID;
    case "file": {
      if (!allowFiles || !raw || typeof raw !== "object") return INVALID;
      const { id, name } = raw as Partial<FileValue>;
      return typeof id === "string" && typeof name === "string"
        ? { id, name }
        : INVALID;
    }
    case "reference":
      return typeof raw === "string" && raw.length <= 64 ? raw : INVALID;
    case "json": {
      const text = JSON.stringify(raw);
      return text.length <= 20_000 ? raw : INVALID;
    }
  }
}

function describe(type: FieldType): string {
  return {
    text: "text",
    number: "a number",
    boolean: "true or false",
    date: "a date (YYYY-MM-DD)",
    file: "an uploaded file",
    reference: "a record id",
    json: "JSON",
  }[type];
}

/** The text a search matches against: every value, as shown. */
export function searchText(data: RecordData): string {
  return Object.values(data)
    .map((v) => displayValue(v))
    .join(" ")
    .toLowerCase();
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") {
    const file = value as Partial<FileValue>;
    if (typeof file.id === "string" && typeof file.name === "string")
      return file.name;
    return JSON.stringify(value);
  }
  return String(value);
}
