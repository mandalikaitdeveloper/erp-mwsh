import { expect, test } from "bun:test";
import { RequestOutletReportSchema, ResponseOutletReportSchema, OUTLET_REPORT_COLUMN_KEYS } from "./outlet.schema.ts";

test("Outlet report preserves scope, slug IDs and canonical columns", () => {
  expect(RequestOutletReportSchema.safeParse({ scope: "ALL" }).success).toBe(true);
  const selected = RequestOutletReportSchema.parse({ scope: "SELECTED", selected_ids: [" a "] });
  if (selected.scope === "SELECTED") expect(selected.selected_ids).toEqual(["a"]);
  expect(RequestOutletReportSchema.safeParse({ scope: "ALL", columns: [...OUTLET_REPORT_COLUMN_KEYS] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: [1] }, { scope: "SELECTED", selected_ids: [" "] },
    { scope: "SELECTED", selected_ids: ["a", " a "] }, { scope: "SELECTED", selected_ids: [] },
    { scope: "ALL", selected_ids: ["a"] }, { scope: "SELECTED" },
    { scope: "ALL", columns: [] }, { scope: "ALL", columns: ["secret"] },
    { scope: "ALL", columns: ["name", "name"] },
    ...["page", "take", "visibleColumns", "unknown"].map(key => ({ scope: "ALL", query: { [key]: 1 } })),
    { scope: "ALL", query: { trash: "false" } }, { scope: "ALL", query: { trash: 0 } },
    { scope: "ALL", query: { sortBy: "secret" } }, { scope: "ALL", query: { sortOrder: "secret" } },
  ]) expect(RequestOutletReportSchema.safeParse(payload).success).toBe(false);
  expect(RequestOutletReportSchema.safeParse({ scope: "ALL", query: { trash: false, sortBy: "name", sortOrder: "asc" } }).success).toBe(true);
  const ids = Array.from({ length: 50_000 }, (_, i) => `slug-${i}`);
  expect(RequestOutletReportSchema.safeParse({ scope: "SELECTED", selected_ids: ids }).success).toBe(true);
  expect(RequestOutletReportSchema.safeParse({ scope: "SELECTED", selected_ids: [...ids, "overflow"] }).success).toBe(false);
});

test("Outlet response is a flat exact table with allowed keys", () => {
  const table = { title: "Outlet", columns: [{ key: "name", label: "Name" }], rows: [{ name: "A" }], total: 1 };
  expect(ResponseOutletReportSchema.safeParse(table).success).toBe(true);
  for (const response of [
    { ...table, total: 2 }, { ...table, rows: [{ name: "A", secret: 1 }] },
    { ...table, rows: [{}] }, { ...table, rows: [{ name: { nested: true } }] },
    { ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: 1 }] },
    { ...table, columns: [...table.columns, ...table.columns] }, { ...table, extra: true },
  ]) expect(ResponseOutletReportSchema.safeParse(response).success).toBe(false);
});

test("Outlet report reuses its exact filter and sort validators", () => {
  expect(RequestOutletReportSchema.safeParse({ scope: "ALL", query: {"type": "RETAIL", "search": " x ", "trash": false, "sortBy": "type", "sortOrder": "asc"} }).success).toBe(true);
  for (const query of [{"type": "invalid"}, {"source": "LOCAL"}, {"is_others": true}]) {
    expect(RequestOutletReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
  }
});
