import { expect, it } from "vitest";
import {
  ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
  ITEM_STOCK_IMPORT_STATE,
  ITEM_STOCK_IMPORT_STATUS_ROW_RESULT,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import {
  ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL,
  ITEM_STOCK_IMPORT_STATE_LABEL,
  ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL,
} from "@/features/warehouse/item-stock/import/import.labels";

it("labels the job state in Indonesian", () => {
  expect(ITEM_STOCK_IMPORT_STATE_LABEL).toEqual({
    QUEUED: "Menunggu",
    RUNNING: "Berjalan",
    DONE: "Selesai",
    FAILED: "Gagal",
  });
  expect(Object.keys(ITEM_STOCK_IMPORT_STATE_LABEL)).toEqual([...ITEM_STOCK_IMPORT_STATE]);
});

it("labels the preview row result in Indonesian", () => {
  expect(ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL).toEqual({ VALID: "Valid", SKIPPED: "Dilewati", ERROR: "Error" });
  expect(Object.keys(ITEM_STOCK_IMPORT_PREVIEW_RESULT_LABEL)).toEqual([...ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT]);
});

it("labels the status row result in Indonesian", () => {
  expect(ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL).toEqual({ SKIPPED: "Dilewati", FAILED: "Gagal" });
  expect(Object.keys(ITEM_STOCK_IMPORT_STATUS_ROW_RESULT_LABEL)).toEqual([...ITEM_STOCK_IMPORT_STATUS_ROW_RESULT]);
});
