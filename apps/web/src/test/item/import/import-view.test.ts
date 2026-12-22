import { describe, expect, it } from "vitest";
import {
  buildItemImportTemplateCsv,
  importProgressPercent,
  importWritableCount,
  previewResultLabel,
} from "@/features/item/import/import-view";

describe("buildItemImportTemplateCsv (AC14)", () => {
  it("writes the FG header row with the purchase columns after OTHERS and the forecast columns last (BR1, BR7, BR12)", () => {
    expect(buildItemImportTemplateCsv("fg")).toBe(
      "SKU,NAME,CATEGORY,UNIT,STATUS,SIZE,GENDER,OTHERS,PLAN PURCHASE,SPECIAL TEST REQUIRED,SUPPLIER,SUPPLIER NAME,PRICE,CURRENCY,MOQ,LEAD TIME,FORECAST GROUP,Z VALUE,FORECAST LEAD TIME,SAFETY\n",
    );
  });

  it("writes the RM header row with MIN STOCK, no SIZE or GENDER, and the purchase columns without PLAN PURCHASE (BR1, BR7)", () => {
    expect(buildItemImportTemplateCsv("rm")).toBe(
      "SKU,NAME,CATEGORY,UNIT,STATUS,MIN STOCK,OTHERS,SPECIAL TEST REQUIRED,SUPPLIER,SUPPLIER NAME,PRICE,CURRENCY,MOQ,LEAD TIME\n",
    );
  });
});

describe("buildItemImportTemplateCsv (AC18, BR7)", () => {
  it("AC18 writes an RM header with no DESCRIPTION column", () => {
    const header = buildItemImportTemplateCsv("rm").split("\n")[0]?.split(",") ?? [];

    expect(header).not.toContain("DESCRIPTION");
  });

  it("AC18 writes an FG header with no DESCRIPTION column", () => {
    const header = buildItemImportTemplateCsv("fg").split("\n")[0]?.split(",") ?? [];

    expect(header).not.toContain("DESCRIPTION");
  });
});

describe("previewResultLabel (AC12, AC13, AC25)", () => {
  it("labels a new SKU as baru in both modes", () => {
    expect(previewResultLabel("create", "update")).toBe("baru");
    expect(previewResultLabel("create", "skip")).toBe("baru");
  });

  it("labels an update and a restore as update and pulihkan in update mode", () => {
    expect(previewResultLabel("update", "update")).toBe("update");
    expect(previewResultLabel("restore", "update")).toBe("pulihkan");
  });

  it("labels an existing SKU as dilewati in skip mode, live or trashed", () => {
    expect(previewResultLabel("update", "skip")).toBe("dilewati");
    expect(previewResultLabel("restore", "skip")).toBe("dilewati");
  });

  it("labels a row error as error in both modes", () => {
    expect(previewResultLabel("error", "update")).toBe("error");
    expect(previewResultLabel("error", "skip")).toBe("error");
  });
});

describe("importWritableCount (BR23)", () => {
  const counts = { create: 1, update: 2, restore: 3 };

  it("counts new, existing, and trashed SKUs in update mode", () => {
    expect(importWritableCount(counts, "update")).toBe(6);
  });

  it("counts only new SKUs in skip mode", () => {
    expect(importWritableCount(counts, "skip")).toBe(1);
  });
});

describe("importProgressPercent", () => {
  it("returns 0 for an empty file", () => {
    expect(importProgressPercent(0, 0)).toBe(0);
  });

  it("rounds the processed share of the total", () => {
    expect(importProgressPercent(2, 5)).toBe(40);
    expect(importProgressPercent(1, 3)).toBe(33);
  });

  it("returns 100 when every row is processed", () => {
    expect(importProgressPercent(5, 5)).toBe(100);
  });
});
