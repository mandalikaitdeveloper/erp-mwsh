import { describe, expect, test } from "bun:test";
import {
  ParamRmRecommendationSettingSchema,
  RequestRmRecommendationSettingSchema,
  ResponseRmRecommendationSettingSchema,
} from "./recommendation-settings.schema.ts";

describe("RM recommendation settings contract", () => {
  test("param accepts only planning groups", () => {
    for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL"]) {
      expect(ParamRmRecommendationSettingSchema.safeParse({ group }).success).toBe(true);
    }
    for (const group of ["ALL", "ffo", "", undefined]) {
      expect(ParamRmRecommendationSettingSchema.safeParse({ group }).success).toBe(false);
    }
  });

  test("request requires both horizons as integers 1–12", () => {
    expect(RequestRmRecommendationSettingSchema.safeParse({ need_horizon: 6, open_po_months: 1 }).success).toBe(true);
    expect(RequestRmRecommendationSettingSchema.safeParse({ need_horizon: 12, open_po_months: 12 }).success).toBe(true);
    for (const body of [
      { need_horizon: 0, open_po_months: 3 },
      { need_horizon: 13, open_po_months: 3 },
      { need_horizon: 4, open_po_months: 0 },
      { need_horizon: 4.5, open_po_months: 3 },
      { need_horizon: "4", open_po_months: 3 },
      { need_horizon: 4 },
      { open_po_months: 3 },
      {},
    ]) {
      expect(RequestRmRecommendationSettingSchema.safeParse(body).success).toBe(false);
    }
  });

  test("response carries group, horizons, actor and a Date", () => {
    const parsed = ResponseRmRecommendationSettingSchema.parse({
      group: "FP_IMPORT", need_horizon: 4, open_po_months: 3, updated_by: null, updated_at: "2026-10-12T08:00:00.000Z",
    });
    expect(parsed.updated_at).toBeInstanceOf(Date);
    expect(parsed).toMatchObject({ group: "FP_IMPORT", need_horizon: 4, open_po_months: 3, updated_by: null });
    expect(ResponseRmRecommendationSettingSchema.safeParse({ group: "FFO", need_horizon: 4, open_po_months: 3, updated_by: "a@b.c" }).success).toBe(false);
  });
});
