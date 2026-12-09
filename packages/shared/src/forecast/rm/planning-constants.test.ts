import { describe, expect, test } from "bun:test";
import { EXCLUDED_FORECAST_SKUS, KERTAS_TESTER_SKU_PREFIXES } from "./index.ts";

describe("RM planning constants (BR11, BR17)", () => {
  test("Kertas Tester prefixes: FG items start with KT, RM items start with KA-", () => {
    expect(KERTAS_TESTER_SKU_PREFIXES).toEqual({ FG: "KT", RM: "KA-" });
  });

  test("the excluded SKU list holds FO-ALK only", () => {
    expect([...EXCLUDED_FORECAST_SKUS]).toEqual(["FO-ALK"]);
  });

  test("the constants are exported from the module index", async () => {
    const index = await import("./index.ts");
    expect(index.KERTAS_TESTER_SKU_PREFIXES).toBe(KERTAS_TESTER_SKU_PREFIXES);
    expect(index.EXCLUDED_FORECAST_SKUS).toBe(EXCLUDED_FORECAST_SKUS);
  });
});
