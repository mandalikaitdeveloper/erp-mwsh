import { SUPPLIER_IMPORT_HEADERS } from "./import/import.schema.ts";
import { expect, test } from "bun:test";
import { RequestSupplierReportSchema, ResponseSupplierReportSchema, SUPPLIER_REPORT_COLUMN_KEYS } from "./supplier.schema.ts";

test("Supplier report preserves scope, slug IDs and canonical columns", () => {
  expect(RequestSupplierReportSchema.safeParse({ scope: "ALL" }).success).toBe(true);
  const selected = RequestSupplierReportSchema.parse({ scope: "SELECTED", selected_ids: [" a "] });
  if (selected.scope === "SELECTED") expect(selected.selected_ids).toEqual(["a"]);
  expect(RequestSupplierReportSchema.safeParse({ scope: "ALL", columns: [...SUPPLIER_REPORT_COLUMN_KEYS] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: [1] }, { scope: "SELECTED", selected_ids: [" "] },
    { scope: "SELECTED", selected_ids: ["a", " a "] }, { scope: "SELECTED", selected_ids: [] },
    { scope: "ALL", selected_ids: ["a"] }, { scope: "SELECTED" },
    { scope: "ALL", columns: [] }, { scope: "ALL", columns: ["secret"] },
    { scope: "ALL", columns: ["name", "name"] },
    ...["page", "take", "visibleColumns", "unknown"].map(key => ({ scope: "ALL", query: { [key]: 1 } })),
    { scope: "ALL", query: { trash: "false" } }, { scope: "ALL", query: { trash: 0 } },
    { scope: "ALL", query: { sortBy: "secret" } }, { scope: "ALL", query: { sortOrder: "secret" } },
  ]) expect(RequestSupplierReportSchema.safeParse(payload).success).toBe(false);
  expect(RequestSupplierReportSchema.safeParse({ scope: "ALL", query: { trash: false, sortBy: "name", sortOrder: "asc" } }).success).toBe(true);
  const ids = Array.from({ length: 50_000 }, (_, i) => `slug-${i}`);
  expect(RequestSupplierReportSchema.safeParse({ scope: "SELECTED", selected_ids: ids }).success).toBe(true);
  expect(RequestSupplierReportSchema.safeParse({ scope: "SELECTED", selected_ids: [...ids, "overflow"] }).success).toBe(false);
});

test("Supplier response is a flat exact table with allowed keys", () => {
  const table = { title: "Supplier", columns: [{ key: "name", label: "Name" }], rows: [{ name: "A" }], total: 1 };
  expect(ResponseSupplierReportSchema.safeParse(table).success).toBe(true);
  for (const response of [
    { ...table, total: 2 }, { ...table, rows: [{ name: "A", secret: 1 }] },
    { ...table, rows: [{}] }, { ...table, rows: [{ name: { nested: true } }] },
    { ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: 1 }] },
    { ...table, columns: [...table.columns, ...table.columns] }, { ...table, extra: true },
  ]) expect(ResponseSupplierReportSchema.safeParse(response).success).toBe(false);
});

test("Supplier report columns match existing import and export headers", () => {
  const actualKeys: string[] = [...SUPPLIER_REPORT_COLUMN_KEYS];
  expect(actualKeys).toEqual([...Object.keys(SUPPLIER_IMPORT_HEADERS), "updated_by", "created_at", "updated_at"]);
});

test("Supplier report reuses its exact filter and sort validators", () => {
  expect(RequestSupplierReportSchema.safeParse({ scope: "ALL", query: {"source": "LOCAL", "search": " x ", "trash": false, "sortBy": "country", "sortOrder": "asc"} }).success).toBe(true);
  for (const query of [{"source": "invalid"}]) {
    expect(RequestSupplierReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
  }
});
