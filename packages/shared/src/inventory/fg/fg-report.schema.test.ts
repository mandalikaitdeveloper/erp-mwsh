import { FG_IMPORT_HEADERS } from "./import/import.schema.ts";
import { expect, test } from "bun:test";
import { RequestFGReportSchema, ResponseFGReportSchema, FG_REPORT_COLUMN_KEYS } from "./fg.schema.ts";

test("FG report preserves scope, slug IDs and canonical columns", () => {
  expect(RequestFGReportSchema.safeParse({ scope: "ALL" }).success).toBe(true);
  const selected = RequestFGReportSchema.parse({ scope: "SELECTED", selected_ids: [" a "] });
  if (selected.scope === "SELECTED") expect(selected.selected_ids).toEqual(["a"]);
  expect(RequestFGReportSchema.safeParse({ scope: "ALL", columns: [...FG_REPORT_COLUMN_KEYS] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: [1] }, { scope: "SELECTED", selected_ids: [" "] },
    { scope: "SELECTED", selected_ids: ["a", " a "] }, { scope: "SELECTED", selected_ids: [] },
    { scope: "ALL", selected_ids: ["a"] }, { scope: "SELECTED" },
    { scope: "ALL", columns: [] }, { scope: "ALL", columns: ["secret"] },
    { scope: "ALL", columns: ["name", "name"] },
    ...["page", "take", "visibleColumns", "unknown"].map(key => ({ scope: "ALL", query: { [key]: 1 } })),
    { scope: "ALL", query: { trash: "false" } }, { scope: "ALL", query: { trash: 0 } },
    { scope: "ALL", query: { sortBy: "secret" } }, { scope: "ALL", query: { sortOrder: "secret" } },
  ]) expect(RequestFGReportSchema.safeParse(payload).success).toBe(false);
  expect(RequestFGReportSchema.safeParse({ scope: "ALL", query: { trash: false, sortBy: "name", sortOrder: "asc" } }).success).toBe(true);
  const ids = Array.from({ length: 50_000 }, (_, i) => `slug-${i}`);
  expect(RequestFGReportSchema.safeParse({ scope: "SELECTED", selected_ids: ids }).success).toBe(true);
  expect(RequestFGReportSchema.safeParse({ scope: "SELECTED", selected_ids: [...ids, "overflow"] }).success).toBe(false);
});

test("FG response is a flat exact table with allowed keys", () => {
  const table = { title: "FG", columns: [{ key: "name", label: "Name" }], rows: [{ name: "A" }], total: 1 };
  expect(ResponseFGReportSchema.safeParse(table).success).toBe(true);
  for (const response of [
    { ...table, total: 2 }, { ...table, rows: [{ name: "A", secret: 1 }] },
    { ...table, rows: [{}] }, { ...table, rows: [{ name: { nested: true } }] },
    { ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: 1 }] },
    { ...table, columns: [...table.columns, ...table.columns] }, { ...table, extra: true },
  ]) expect(ResponseFGReportSchema.safeParse(response).success).toBe(false);
});

test("FG report columns match existing import and export headers", () => {
  const actualKeys: string[] = [...FG_REPORT_COLUMN_KEYS];
  expect(actualKeys).toEqual([...Object.keys(FG_IMPORT_HEADERS), "status", "updatedBy"]);
});

test("FG report has no forecast list columns (S8 BR13)", () => {
  for (const key of ["safety", "distribution", "zValue", "leadTime"]) expect(FG_REPORT_COLUMN_KEYS as readonly string[]).not.toContain(key);
});

test("FG report reuses its exact filter and sort validators", () => {
  expect(RequestFGReportSchema.safeParse({ scope: "ALL", query: {"category_slug": " bath ", "size": 1, "category_id": 1, "size_id": 1, "unit_id": 1, "gender": "MEN", "status": "ACTIVE", "is_others": false, "trash": true, "search": "x", "sortBy": "code", "sortOrder": "asc"} }).success).toBe(true);
  for (const query of [{"size": "1"}, {"size": 0}, {"size": -1}, {"size": 1.5}, {"category_id": "1"}, {"category_id": 0}, {"category_id": -1}, {"category_id": 1.5}, {"size_id": "1"}, {"size_id": 0}, {"size_id": -1}, {"size_id": 1.5}, {"unit_id": "1"}, {"unit_id": 0}, {"unit_id": -1}, {"unit_id": 1.5}, {"is_others": "false"}, {"category_slug": ""}, {"gender": "invalid"}, {"status": "invalid"}]) {
    expect(RequestFGReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
  }
});
