import { expect, test } from "bun:test";
import { RequestUnitReportSchema, ResponseUnitReportSchema } from "./unit.schema.ts";

test("Unit report request uses numeric IDs and excludes pagination", () => {
  expect(RequestUnitReportSchema.parse({ scope: "ALL", query: { search: " kg ", sortBy: "name", sortOrder: "asc" } }).query?.search).toBe("kg");
  expect(RequestUnitReportSchema.safeParse({ scope: "SELECTED", selected_ids: [1, 2], columns: ["id", "name"] }).success).toBe(true);
  for (const payload of [
    { scope: "SELECTED", selected_ids: ["1"] }, { scope: "SELECTED", selected_ids: [0] },
    { scope: "SELECTED", selected_ids: [1.5] }, { scope: "SELECTED", selected_ids: [1, 1] },
    { scope: "SELECTED", selected_ids: [] }, { scope: "ALL", query: { page: 1 } },
    { scope: "ALL", query: { take: 20 } }, { scope: "ALL", query: { sortBy: "secret" } },
    { scope: "ALL", columns: ["secret"] },
  ]) expect(RequestUnitReportSchema.safeParse(payload).success).toBe(false);
});

test("Unit report response limits columns to the Unit contract", () => {
  const table = { title: "Unit", columns: [{ key: "id", label: "ID" }], rows: [{ id: 1 }], total: 1 };
  expect(ResponseUnitReportSchema.safeParse(table).success).toBe(true);
  expect(ResponseUnitReportSchema.safeParse({ ...table, columns: [{ key: "secret", label: "Secret" }], rows: [{ secret: "x" }] }).success).toBe(false);
});
