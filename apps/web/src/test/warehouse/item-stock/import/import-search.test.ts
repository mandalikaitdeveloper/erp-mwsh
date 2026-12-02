import { expect, it } from "vitest";
import { validateItemStockImportSearch } from "@/features/warehouse/item-stock/import/import-search";

const id = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";

it("keeps only a valid import id", () => {
  expect(validateItemStockImportSearch({ import_id: id, extra: "x" })).toStrictEqual({ import_id: id });
});

it.each([{ import_id: "bad" }, {}])("names the key with no value for %j (it overrides the parent)", (raw) => {
  expect(validateItemStockImportSearch(raw)).toStrictEqual({ import_id: undefined });
});
