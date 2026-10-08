import { expect, test } from "bun:test";
import { RequestWarehouseReportSchema, ResponseWarehouseReportSchema, WAREHOUSE_REPORT_COLUMN_KEYS } from "./warehouse.schema.ts";

test("Warehouse report preserves scope, slug IDs and canonical columns", () => {
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL" }).success).toBe(true);
  const selected = RequestWarehouseReportSchema.parse({ scope: "SELECTED", selected_ids: [" a "] });
  if (selected.scope === "SELECTED") expect(selected.selected_ids).toEqual(["a"]);
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", columns: [...WAREHOUSE_REPORT_COLUMN_KEYS] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: [1] }, { scope: "SELECTED", selected_ids: [" "] },
    { scope: "SELECTED", selected_ids: ["a", " a "] }, { scope: "SELECTED", selected_ids: [] },
    { scope: "ALL", selected_ids: ["a"] }, { scope: "SELECTED" },
    { scope: "ALL", columns: [] }, { scope: "ALL", columns: ["secret"] },
    { scope: "ALL", columns: ["name", "name"] },
    ...["page", "take", "visibleColumns", "unknown"].map(key => ({ scope: "ALL", query: { [key]: 1 } })),
    { scope: "ALL", query: { trash: "false" } }, { scope: "ALL", query: { trash: 0 } },
    { scope: "ALL", query: { sortBy: "secret" } }, { scope: "ALL", query: { sortOrder: "secret" } },
  ]) expect(RequestWarehouseReportSchema.safeParse(payload).success).toBe(false);
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", query: { trash: false, sortBy: "name", sortOrder: "asc" } }).success).toBe(true);
  const ids = Array.from({ length: 50_000 }, (_, i) => `slug-${i}`);
  expect(RequestWarehouseReportSchema.safeParse({ scope: "SELECTED", selected_ids: ids }).success).toBe(true);
  expect(RequestWarehouseReportSchema.safeParse({ scope: "SELECTED", selected_ids: [...ids, "overflow"] }).success).toBe(false);
});

test("Warehouse response is a flat exact table with allowed keys", () => {
  const table = { title: "Warehouse", columns: [{ key: "name", label: "Name" }], rows: [{ name: "A" }], total: 1 };
  expect(ResponseWarehouseReportSchema.safeParse(table).success).toBe(true);
  for (const response of [
    { ...table, total: 2 }, { ...table, rows: [{ name: "A", secret: 1 }] },
    { ...table, rows: [{}] }, { ...table, rows: [{ name: { nested: true } }] },
    { ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: 1 }] },
    { ...table, columns: [...table.columns, ...table.columns] }, { ...table, extra: true },
  ]) expect(ResponseWarehouseReportSchema.safeParse(response).success).toBe(false);
});

test("Warehouse report reuses its exact filter and sort validators", () => {
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", query: {"type": "FINISH_GOODS", "search": " x ", "trash": false, "sortBy": "name", "sortOrder": "asc"} }).success).toBe(true);
  for (const query of [{"type": "invalid"}, {"source": "LOCAL"}, {"is_others": true}]) {
    expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
  }
});

test("Warehouse report includes public coordinates, slug and flat joined outlets", () => {
  const keys = ["slug", "latitude", "longitude", "outlets"];
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", columns: keys }).success).toBe(true);
  expect(ResponseWarehouseReportSchema.safeParse({
    title: "Warehouse",
    columns: keys.map(key => ({ key, label: key })),
    rows: [{ slug: "warehouse-a", latitude: -6.2, longitude: 106.8, outlets: "OUT-1 — Outlet A" }],
    total: 1,
  }).success).toBe(true);
  expect(RequestWarehouseReportSchema.safeParse({ scope: "ALL", columns: ["supplied_outlets"] }).success).toBe(false);
});
