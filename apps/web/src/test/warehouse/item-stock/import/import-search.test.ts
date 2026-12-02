import { expect, it } from "vitest";
import { validateItemStockImportSearch } from "@/features/warehouse/item-stock/import/import-search";

it("keeps only a valid import id", () => {
  const id = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";
  expect(validateItemStockImportSearch({ import_id: id, extra: "x" })).toEqual({ import_id: id });
  expect(validateItemStockImportSearch({ import_id: "bad" })).toEqual({ import_id: undefined });
});
