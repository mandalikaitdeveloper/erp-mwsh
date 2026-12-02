import { expect, it } from "vitest";
import { importProgressPercent, importResultMessage, itemStockImportTemplateFileName } from "@/features/warehouse/item-stock/import/import-view";

it("formats the template name, progress, and result", () => {
  expect(itemStockImportTemplateFileName("rm")).toBe("template-saldo-awal-rm.csv");
  expect(importProgressPercent(1, 2)).toBe(50);
  expect(importProgressPercent(0, 0)).toBe(0);
  expect(importResultMessage({ import_id: "id", state: "DONE", total: 3, processed: 3, posted: 2, skipped: 1, failed: 0, failed_reason: null, rows: [] })).toBe("Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal.");
});
