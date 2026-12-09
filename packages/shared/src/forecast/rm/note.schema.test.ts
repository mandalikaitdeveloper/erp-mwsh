import { describe, expect, test } from "bun:test";
import {
  ParamRmNoteSchema,
  QueryRmNoteHistorySchema,
  RequestRmNoteSaveSchema,
  ResponseRmNoteHistorySchema,
  ResponseRmNoteHistoryListSchema,
  ResponseRmNoteSchema,
  RM_NOTE_MAX_LENGTH,
} from "./note.schema.ts";

const save = { month: 11, year: 2026, text: "Order maju", version: 0 };
const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe("RM note save body", () => {
  test("accepts a valid body", () => {
    expect(RequestRmNoteSaveSchema.parse(save)).toEqual(save);
  });

  test("accepts an empty text: an empty save clears the note (BR2, BR3)", () => {
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: "" })).toBe(true);
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: "   \n " })).toBe(true);
  });

  test("keeps line breaks and does not trim (the service trims)", () => {
    expect(RequestRmNoteSaveSchema.parse({ ...save, text: " a\nb " }).text).toBe(" a\nb ");
  });

  test("refuses a text over 2000 characters", () => {
    expect(RM_NOTE_MAX_LENGTH).toBe(2000);
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: "x".repeat(2000) })).toBe(true);
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: "x".repeat(2001) })).toBe(false);
  });

  test("refuses month and year out of range (BR9)", () => {
    expect(ok(RequestRmNoteSaveSchema, { ...save, month: 0 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, month: 13 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, year: 1999 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, year: 2101 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, month: 1.5 })).toBe(false);
  });

  test("version is an integer >= 0 (0 = no note yet, BR5)", () => {
    expect(ok(RequestRmNoteSaveSchema, { ...save, version: -1 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, version: 1.5 })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { month: 11, year: 2026, text: "a" })).toBe(false);
  });

  test("is strict: client-set fields are refused (AB1)", () => {
    for (const extra of [{ created_by: "x@y.z" }, { updated_by: "x" }, { rm_id: "id" }, { unknown: 1 }]) {
      expect(ok(RequestRmNoteSaveSchema, { ...save, ...extra })).toBe(false);
    }
  });

  test("requires a string text", () => {
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: null })).toBe(false);
    expect(ok(RequestRmNoteSaveSchema, { ...save, text: 5 })).toBe(false);
  });
});

describe("RM note param", () => {
  test("takes an item_id UUID and refuses an empty value, a slug, or the old rm_slug (BR19)", () => {
    const itemId = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
    expect(ParamRmNoteSchema.parse({ item_id: itemId }).item_id).toBe(itemId);
    expect(ok(ParamRmNoteSchema, { item_id: " " })).toBe(false);
    expect(ok(ParamRmNoteSchema, { item_id: "rm-1" })).toBe(false);
    expect(ok(ParamRmNoteSchema, { rm_slug: "rm-1" })).toBe(false);
  });
});

describe("RM note history query", () => {
  test("parses query strings and accepts no period", () => {
    expect(QueryRmNoteHistorySchema.parse({ page: "2", take: "50" })).toEqual({ page: 2, take: 50 });
    expect(QueryRmNoteHistorySchema.parse({})).toEqual({});
  });

  test("accepts one period: month and year together", () => {
    expect(QueryRmNoteHistorySchema.parse({ month: "11", year: "2026" })).toEqual({ month: 11, year: 2026 });
  });

  test("refuses month without year and year without month", () => {
    expect(ok(QueryRmNoteHistorySchema, { month: "11" })).toBe(false);
    expect(ok(QueryRmNoteHistorySchema, { year: "2026" })).toBe(false);
  });

  test("caps take at 100 and refuses page 0", () => {
    expect(ok(QueryRmNoteHistorySchema, { take: "101" })).toBe(false);
    expect(ok(QueryRmNoteHistorySchema, { page: "0" })).toBe(false);
  });

  test("is strict: unknown query keys are refused", () => {
    expect(ok(QueryRmNoteHistorySchema, { sortBy: "id" })).toBe(false);
  });
});

describe("RM note responses", () => {
  const note = { text: "Order maju", version: 2, updated_by: "a@b.c", updated_at: "2026-11-11T07:00:00.000Z" };

  test("note object parses wire dates", () => {
    expect(ResponseRmNoteSchema.parse(note).updated_at).toBeInstanceOf(Date);
  });

  test("history row: create, change, and clear", () => {
    const base = { id: "u1", month: 11, year: 2026, version_after: 1, changed_by: "a@b.c", changed_at: "2026-11-11T07:00:00.000Z" };
    expect(ok(ResponseRmNoteHistorySchema, { ...base, text_before: null, text_after: "a" })).toBe(true);
    expect(ok(ResponseRmNoteHistorySchema, { ...base, text_before: "a", text_after: "b" })).toBe(true);
    expect(ok(ResponseRmNoteHistorySchema, { ...base, text_before: "a", text_after: null, version_after: 0 })).toBe(true);
  });

  test("history list is paginated", () => {
    expect(ok(ResponseRmNoteHistoryListSchema, { items: [], total: 0, page: 1, take: 20, query: {} })).toBe(true);
  });
});
