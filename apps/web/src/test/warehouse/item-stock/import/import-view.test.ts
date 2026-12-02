import { expect, it } from "vitest";
import {
  importProgressPercent,
  importResultMessage,
  importUploadErrorMessage,
  itemStockImportTemplateFileName,
} from "@/features/warehouse/item-stock/import/import-view";
import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { ApiClientError } from "@/lib/api";

it("formats the template name, progress, and result", () => {
  expect(itemStockImportTemplateFileName("rm")).toBe("template-saldo-awal-rm.csv");
  expect(importProgressPercent(1, 2)).toBe(50);
  expect(importProgressPercent(0, 0)).toBe(0);
  const status: ResponseItemStockImportStatusDTO = {
    import_id: "id",
    state: "DONE",
    total: 3,
    processed: 3,
    posted: 2,
    skipped: 1,
    failed: 0,
    failed_reason: null,
    rows: [],
  };
  expect(importResultMessage(status)).toBe("Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal.");
});

it("keeps the server text of a refused upload and hides a server fault", () => {
  const message = (error: unknown) => importUploadErrorMessage(error);
  const fixed = "File gagal diunggah. Coba lagi.";
  expect(message(new ApiClientError(400, "Header harus SKU dan QTY."))).toBe("Header harus SKU dan QTY.");
  expect(message(new ApiClientError(413, "Berkas terlalu besar.")))
    .toBe("Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris.");
  expect(message(new ApiClientError(502, "Bad Gateway"))).toBe(fixed);
  expect(message(new Error("offline"))).toBe(fixed);
});
