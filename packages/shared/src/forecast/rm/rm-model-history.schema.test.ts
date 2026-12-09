import { describe, expect, test } from "bun:test";
import { FORECAST_MODEL_DECISION_REASON, ForecastModelDecisionReasonEnumSchema } from "../../enums.js";
import { ParamForecastRmSchema } from "./rm-forecast.schema.js";
import {
  RM_MODEL_HISTORY_MAX_ITEMS,
  ResponseRmModelHistoryItemSchema,
  ResponseRmModelHistorySchema,
} from "./rm-model-history.schema.js";

// AC16: November ran Auto with previous THETA 18.50, best ETS 16.00, chosen ETS, reason margin, margin 2, no threshold.
const marginItem = {
  year: 2026,
  month: 11,
  previous_model: "THETA",
  previous_mape: 18.5,
  best_model: "ETS",
  best_mape: 16,
  chosen_model: "ETS",
  chosen_mape: 16,
  reason: "MARGIN",
  margin_used: 2,
  threshold_used: null,
  updated_at: "2026-11-30T08:00:00.000Z",
} as const;

// AC6 / AC7 shape: no previous model, no best model, no MAPE (NO_MAPE).
const noMapeItem = {
  ...marginItem,
  month: 10,
  previous_model: null,
  previous_mape: null,
  best_model: null,
  best_mape: null,
  chosen_model: "LINEAR_REGRESSION",
  chosen_mape: null,
  reason: "NO_MAPE",
} as const;

const history = (items: readonly unknown[]) => ({
  item_id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f",
  sku: "RM-001",
  name: "Bibit Rose",
  item_type: "RM",
  items,
});

describe("ForecastModelDecisionReason enum", () => {
  test("holds the seven reasons of data.md in Prisma order", () => {
    expect(FORECAST_MODEL_DECISION_REASON).toEqual(["NEW", "THRESHOLD", "MARGIN", "KEPT", "NO_MAPE", "MARGIN_OFF", "MANUAL"]);
    expect(ForecastModelDecisionReasonEnumSchema.safeParse("AUTO").success).toBe(false);
  });
});

describe("GET /forecast/rm/:rm_slug/model-history contract", () => {
  test("path uses the item param schema: a non-UUID is rejected (api.md 422)", () => {
    expect(ParamForecastRmSchema.parse({ item_id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f" })).toEqual({ item_id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f" });
    expect(ParamForecastRmSchema.safeParse({ item_id: "" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ item_id: "bibit-rose" }).success).toBe(false);
  });

  test("parses the RM identity and the decisions newest first (AC16)", () => {
    const parsed = ResponseRmModelHistorySchema.parse(history([marginItem, noMapeItem]));

    expect(parsed.item_id).toBe("0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f");
    expect(parsed.sku).toBe("RM-001");
    expect(parsed.name).toBe("Bibit Rose");
    expect(parsed.item_type).toBe("RM");
    expect(parsed.items.map((item) => [item.month, item.reason])).toEqual([[11, "MARGIN"], [10, "NO_MAPE"]]);
    expect(parsed.items[0]!.updated_at).toBeInstanceOf(Date);
  });

  test("accepts an item without decisions and refuses a missing SKU", () => {
    expect(ResponseRmModelHistorySchema.safeParse(history([])).success).toBe(true);
    expect(ResponseRmModelHistorySchema.safeParse({ ...history([]), sku: undefined }).success).toBe(false);
  });

  test(`accepts at most ${RM_MODEL_HISTORY_MAX_ITEMS} decisions`, () => {
    expect(RM_MODEL_HISTORY_MAX_ITEMS).toBe(36);
    expect(ResponseRmModelHistorySchema.safeParse(history(Array.from({ length: 36 }, () => marginItem))).success).toBe(true);
    expect(ResponseRmModelHistorySchema.safeParse(history(Array.from({ length: 37 }, () => marginItem))).success).toBe(false);
  });

  test("accepts each of the seven reasons", () => {
    for (const reason of FORECAST_MODEL_DECISION_REASON) {
      expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, reason }).success).toBe(true);
    }
  });

  test("accepts the null columns of a decision without a previous model, best model, or MAPE", () => {
    expect(ResponseRmModelHistoryItemSchema.safeParse(noMapeItem).success).toBe(true);
  });

  test.each(["previous_model", "best_model", "chosen_model"] as const)("rejects AUTO and PERCENTAGE as %s", (field) => {
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, [field]: "AUTO" }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, [field]: "PERCENTAGE" }).success).toBe(false);
  });

  test("rejects a null chosen model and an unknown reason", () => {
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, chosen_model: null }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, reason: "SWITCH" }).success).toBe(false);
  });

  test.each(["previous_mape", "best_mape", "chosen_mape"] as const)("rejects a negative or string %s", (field) => {
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, [field]: -0.01 }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, [field]: "16.00" }).success).toBe(false);
  });

  test("bounds the period, the margin used, and the threshold used", () => {
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, month: 13 }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, year: 1999 }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, margin_used: 100.01 }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, margin_used: null }).success).toBe(false);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, threshold_used: 15 }).success).toBe(true);
    expect(ResponseRmModelHistoryItemSchema.safeParse({ ...marginItem, threshold_used: -1 }).success).toBe(false);
  });
});
