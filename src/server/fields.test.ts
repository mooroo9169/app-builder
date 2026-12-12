import { describe, expect, it } from "vitest";
import { fieldsSchema, toIdentifier, validateRecord, type Field } from "./fields";

const fields: Field[] = [
  { name: "title", type: "text" },
  { name: "pages", type: "number" },
  { name: "read", type: "boolean" },
  { name: "due", type: "date" },
  { name: "cover", type: "file" },
  { name: "meta", type: "json" },
];

describe("validateRecord", () => {
  it("coerces values to their field types", () => {
    expect(
      validateRecord(fields, { title: "Dune", pages: "412", read: "true", due: "2026-03-01", meta: { a: 1 } }),
    ).toEqual({ ok: true, data: { title: "Dune", pages: 412, read: true, due: "2026-03-01", meta: { a: 1 } } });
  });
  it("refuses unknown fields and wrong types", () => {
    expect(validateRecord(fields, { colour: "red" })).toMatchObject({ ok: false });
    expect(validateRecord(fields, { pages: "many" })).toMatchObject({ ok: false });
    expect(validateRecord(fields, { due: "soon" })).toMatchObject({ ok: false });
  });
  it("keeps visitors from setting file fields", () => {
    const file = { cover: { id: "f1", name: "a.png" } };
    expect(validateRecord(fields, file)).toMatchObject({ ok: true });
    expect(validateRecord(fields, file, { allowFiles: false })).toMatchObject({ ok: false });
  });
});

describe("fields", () => {
  it("normalizes names and refuses duplicates", () => {
    expect(toIdentifier(" Meeting Notes ")).toBe("meeting_notes");
    expect(fieldsSchema.safeParse([{ name: "A", type: "text" }, { name: "a", type: "text" }]).success).toBe(false);
    expect(fieldsSchema.safeParse([{ name: "id", type: "text" }]).success).toBe(false);
  });
});
