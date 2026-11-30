import { describe, expect, it } from "vitest";
import {
  firstCsvLine, importExecutableCount, importFileHeaders, importProgressPercent,
  importResultMessage, ISSUANCE_IMPORT_RESULT_LABEL, issuanceImportTemplateFileName,
} from "@/features/item/issuance/import/import-view";
import { previewOf, statusOf } from "./fixtures";

describe("issuance import template file names (BR13)", () => {
  it("names the single-channel template with the server name of its type", () => {
    expect(issuanceImportTemplateFileName("fg", "single")).toBe("template-import-issuance-fg-satu-channel.csv");
  });

  it("names the all-channel template of rm with the server name", () => {
    expect(issuanceImportTemplateFileName("rm", "multi")).toBe("template-import-issuance-rm-semua-channel.csv");
  });
});

describe("importFileHeaders / firstCsvLine", () => {
  it("takes the first line, drops a BOM and quotes, and trims each header", () => {
    expect(importFileHeaders('﻿"SKU", QTY \r\nGOR-30,7\n')).toEqual(["SKU", "QTY"]);
  });

  it("reads only the first line of the text", () => {
    expect(firstCsvLine("SKU,QTY\nGOR-30,7\nMYS-30,3")).toBe("SKU,QTY");
  });

  it("returns an empty header list for an empty file", () => {
    expect(importFileHeaders("")).toEqual([""]);
  });
});

describe("importExecutableCount", () => {
  it("counts every valid entry, so a file with only a locked entry still executes (AC15)", () => {
    const preview = previewOf([
      { source_row: 2, sku: "GOR-30", result: "locked" },
      { source_row: 3, sku: "NEW-01", result: "error", errors: ["SKU tidak dikenal"] },
    ]);

    expect(importExecutableCount(preview)).toBe(1);
  });

  it("is 0 when every entry is an error", () => {
    expect(importExecutableCount(previewOf([{ source_row: 2, sku: "X", result: "error", errors: ["x"] }]))).toBe(0);
  });
});

describe("importProgressPercent / importResultMessage", () => {
  it("rounds the share of processed entries and shows 0 for an empty file", () => {
    expect(importProgressPercent(1, 3)).toBe(33);
    expect(importProgressPercent(0, 0)).toBe(0);
  });

  it("writes the completion sentence of ui.md", () => {
    const status = statusOf({ state: "completed", written: 120, skipped_locked: 2, unchanged: 30, failed: 3 });

    expect(importResultMessage(status)).toBe("Import selesai. 120 ditulis, 2 dilewati karena terkunci, 30 tanpa perubahan, 3 gagal.");
  });

  it("labels each row result with the ui.md text", () => {
    expect(ISSUANCE_IMPORT_RESULT_LABEL).toEqual({
      write: "Ditulis", unchanged: "Tanpa perubahan", locked: "Dilewati: terkunci", error: "Eror",
    });
  });
});
