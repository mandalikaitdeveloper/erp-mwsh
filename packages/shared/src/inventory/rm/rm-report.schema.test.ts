import { RM_IMPORT_HEADERS } from "./import/import.schema.ts";
import { expect, test } from "bun:test";
import { RequestRMReportSchema, ResponseRMReportSchema, RM_REPORT_COLUMN_KEYS } from "./rm.schema.ts";

test("RM report preserves scope, slug IDs and canonical columns", () => {
  expect(RequestRMReportSchema.safeParse({ scope: "ALL" }).success).toBe(true);
  const selected = RequestRMReportSchema.parse({ scope: "SELECTED", selected_ids: [" a "] });
  if (selected.scope === "SELECTED") expect(selected.selected_ids).toEqual(["a"]);
  expect(RequestRMReportSchema.safeParse({ scope: "ALL", columns: [...RM_REPORT_COLUMN_KEYS] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: [1] }, { scope: "SELECTED", selected_ids: [" "] },
    { scope: "SELECTED", selected_ids: ["a", " a "] }, { scope: "SELECTED", selected_ids: [] },
    { scope: "ALL", selected_ids: ["a"] }, { scope: "SELECTED" },
    { scope: "ALL", columns: [] }, { scope: "ALL", columns: ["secret"] },
    { scope: "ALL", columns: ["name", "name"] },
    ...["page", "take", "visibleColumns", "unknown"].map(key => ({ scope: "ALL", query: { [key]: 1 } })),
    { scope: "ALL", query: { trash: "false" } }, { scope: "ALL", query: { trash: 0 } },
    { scope: "ALL", query: { sortBy: "secret" } }, { scope: "ALL", query: { sortOrder: "secret" } },
  ]) expect(RequestRMReportSchema.safeParse(payload).success).toBe(false);
  expect(RequestRMReportSchema.safeParse({ scope: "ALL", query: { trash: false, sortBy: "name", sortOrder: "asc" } }).success).toBe(true);
  const ids = Array.from({ length: 50_000 }, (_, i) => `slug-${i}`);
  expect(RequestRMReportSchema.safeParse({ scope: "SELECTED", selected_ids: ids }).success).toBe(true);
  expect(RequestRMReportSchema.safeParse({ scope: "SELECTED", selected_ids: [...ids, "overflow"] }).success).toBe(false);
});

test("RM response is a flat exact table with allowed keys", () => {
  const table = { title: "RM", columns: [{ key: "name", label: "Name" }], rows: [{ name: "A" }], total: 1 };
  expect(ResponseRMReportSchema.safeParse(table).success).toBe(true);
  for (const response of [
    { ...table, total: 2 }, { ...table, rows: [{ name: "A", secret: 1 }] },
    { ...table, rows: [{}] }, { ...table, rows: [{ name: { nested: true } }] },
    { ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: 1 }] },
    { ...table, columns: [...table.columns, ...table.columns] }, { ...table, extra: true },
  ]) expect(ResponseRMReportSchema.safeParse(response).success).toBe(false);
});

test("RM report columns match existing import and export headers", () => {
  const actualKeys: string[] = [...RM_REPORT_COLUMN_KEYS];
  // IM3: the report adds the item "status" column right after "name"; the import has no status column.
  const importKeys = Object.keys(RM_IMPORT_HEADERS);
  const nameIndex = importKeys.indexOf("name");
  expect(nameIndex).toBe(2);
  expect(actualKeys).toEqual([
    ...importKeys.slice(0, nameIndex + 1), "status", ...importKeys.slice(nameIndex + 1),
    "currency", "priceIdr", "updatedBy",
  ]);
});

test("RM report reuses its exact filter and sort validators", () => {
  expect(RequestRMReportSchema.safeParse({ scope: "ALL", query: {"category_slug": " c ", "unit_slug": "u", "supplier_slug": "s", "trash": false, "is_others": true, "search": " x ", "sortBy": "category", "sortOrder": "asc"} }).success).toBe(true);
  for (const query of [{"is_others": "false"}, {"source": "LOCAL"}]) {
    expect(RequestRMReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
  }
});
