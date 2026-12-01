import { describe, expect, it } from "vitest";
import { bomSafetySourceLabel, bomSafetySummary } from "@/features/forecast/recipe/bom-safety-text";

describe("bomSafetySourceLabel", () => {
  it("FORECAST caption names the Model case on the first month and FG Others 0 (AC13 T4)", () => {
    const text = bomSafetySourceLabel("FORECAST", undefined);
    expect(text).toBe("= Safety Stock FC, atau bagian safety M1 bila FG Model di bulan pertama run. FG Others 0");
  });
  it("AVG_SALES caption keeps its words", () => {
    expect(bomSafetySourceLabel("AVG_SALES", 4)).toBe("= rata-rata Sales 4 bln × %Safety FG");
    expect(bomSafetySourceLabel("AVG_SALES", undefined)).toBe("= rata-rata Sales N bln × %Safety FG");
  });
});

describe("bomSafetySummary", () => {
  it("FORECAST hint states the Model case, the BOM conversion, and FG Others 0 (AC13 T5)", () => {
    const text = bomSafetySummary("FORECAST", undefined);
    expect(text).toBe(
      "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. "
      + "Safety Stock memakai Safety Stock FC × BOM. "
      + "FG Model di bulan pertama run memakai bagian safety M1 yang dibulatkan ke unit FG, lalu × BOM. "
      + "FG Others memberi 0.",
    );
    expect(text).not.toContain("tidak ditambahkan lagi");
    expect(text).not.toContain("tidak menambahkannya lagi");
  });
  it("AVG_SALES hint is a whole sentence with the window value", () => {
    expect(bomSafetySummary("AVG_SALES", 6)).toBe(
      "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material. "
      + "Safety Stock memakai rata-rata pengeluaran FG 6 bulan terakhir × %Safety FG ÷ 100 × BOM.",
    );
  });
});
