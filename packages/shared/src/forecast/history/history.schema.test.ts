import { describe, expect, test } from "bun:test";
import {
  ForecastArchiveScopeSchema,
  ForecastHistoryCompleteContextSchema,
  ForecastHistoryContextSchema,
  ForecastHistoryLegacyContextSchema,
  ForecastHistoryLiveContextSchema,
} from "./history-meta.schema.js";
import {
  ForecastArchiveLegacyFgPayloadSchema,
  isForecastArchivePayloadCompatible,
} from "./history-payload.schema.js";
import {
  ForecastHistoryStoredRowSchema,
  ParamForecastHistorySchema,
  QueryForecastHistorySchema,
  RequestForecastHistorySchema,
} from "./history.schema.js";

const completeContext = {
  state: "COMPLETE",
  scope: "FG_GENERAL",
  month: 10,
  year: 2026,
  archive_id: "11111111-1111-1111-1111-111111111111",
  horizon: 5,
  po_months: null,
  source: "FG_MODEL",
  captured_settings: {
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    use_size_calc_default: false,
    fg_forecast_active: true,
  },
  growth: [{ month: 10, year: 2026, value: 1.5 }],
  finalized_at: "2026-10-06T14:00:00.000Z",
  finalized_by: "admin@test.local",
  schema_version: 1,
  calculation_version: "v1",
};

const legacyFgPayload = {
  kind: "LEGACY_FG",
  month: 10,
  year: 2026,
  base_forecast: 100,
  final_forecast: 120,
  need_produce: 250,
  system_ratio: null,
  additional_ratio: null,
  trend: "STABLE",
  model_used: "LINEAR_REGRESSION",
  is_actionable: false,
  safety_stock_quantity: 18,
  safety_stock_ratio: 2,
  mean_absolute_error: 4,
  safety_percentage_snapshot: 3.5,
  distribution_percentage_snapshot: null,
  reference_distribution_percentage_snapshot: null,
} as const;

describe("forecast history scope/state", () => {
  test("accepts only the three archive scopes", () => {
    expect(ForecastArchiveScopeSchema.safeParse("RM").success).toBe(true);
    expect(ForecastArchiveScopeSchema.safeParse("FG").success).toBe(false);
  });

  test("LIVE context parses and carries no invented archive id", () => {
    const parsed = ForecastHistoryLiveContextSchema.parse({
      state: "LIVE",
      scope: "RM",
      month: 10,
      year: 2026,
    });
    expect(parsed.state).toBe("LIVE");
    expect("archive_id" in parsed).toBe(false);
  });

  test("COMPLETE context requires horizon, finalizer and versions", () => {
    expect(ForecastHistoryCompleteContextSchema.safeParse(completeContext).success).toBe(true);
    const { horizon: _h, ...missingHorizon } = completeContext;
    expect(ForecastHistoryCompleteContextSchema.safeParse(missingHorizon).success).toBe(false);
    expect(
      ForecastHistoryCompleteContextSchema.safeParse({ ...completeContext, finalized_by: "" })
        .success,
    ).toBe(false);
  });

  test("LEGACY context exposes explicit nulls plus classification basis", () => {
    const parsed = ForecastHistoryLegacyContextSchema.parse({
      state: "LEGACY_INCOMPLETE",
      scope: "FG_OTHERS",
      month: 10,
      year: 2026,
      archive_id: "22222222-2222-2222-2222-222222222222",
      horizon: null,
      po_months: null,
      source: null,
      captured_settings: null,
      growth: null,
      finalized_at: null,
      finalized_by: null,
      schema_version: 0,
      calculation_version: null,
      classification_basis: "CURRENT_MASTER_AT_MIGRATION",
    });
    expect(parsed.finalized_at).toBeNull();
    expect(
      ForecastHistoryLegacyContextSchema.safeParse({ ...parsed, classification_basis: undefined })
        .success,
    ).toBe(false);
  });

  test("context union rejects an unknown state", () => {
    expect(ForecastHistoryContextSchema.safeParse({ state: "DRAFT", scope: "RM" }).success).toBe(
      false,
    );
  });
});

describe("forecast history payload", () => {
  test("legacy payload enforces strict numbers and booleans", () => {
    expect(ForecastArchiveLegacyFgPayloadSchema.safeParse(legacyFgPayload).success).toBe(true);
    expect(
      ForecastArchiveLegacyFgPayloadSchema.safeParse({ ...legacyFgPayload, final_forecast: "120" })
        .success,
    ).toBe(false);
    expect(
      ForecastArchiveLegacyFgPayloadSchema.safeParse({ ...legacyFgPayload, is_actionable: "false" })
        .success,
    ).toBe(false);
  });

  test("legacy payload tolerates unknown extra fields", () => {
    const parsed = ForecastArchiveLegacyFgPayloadSchema.safeParse({
      ...legacyFgPayload,
      something_new: 42,
    });
    expect(parsed.success).toBe(true);
  });

  test("payload kind must match the archive scope", () => {
    expect(isForecastArchivePayloadCompatible("FG", "FG_GENERAL")).toBe(true);
    expect(isForecastArchivePayloadCompatible("FG", "RM")).toBe(false);
    expect(isForecastArchivePayloadCompatible("LEGACY_RM", "RM")).toBe(true);
    expect(isForecastArchivePayloadCompatible("LEGACY_RM", "FG_OTHERS")).toBe(false);
  });

  test("stored row rejects an inconsistent payload kind/scope", () => {
    const row = {
      scope: "FG_GENERAL",
      entity_key: "a1a1a1a1-1111-1111-1111-111111111111",
      slug: "fg-gen",
      code: "FG-GEN",
      name: "FG General",
      supplier_group: null,
      hidden: false,
      ordinal: 0,
      need_quantity: 250,
      payload: legacyFgPayload,
      provenance: { legacy: true, classification_basis: "CURRENT_MASTER_AT_MIGRATION" },
    };
    expect(ForecastHistoryStoredRowSchema.safeParse(row).success).toBe(true);
    expect(ForecastHistoryStoredRowSchema.safeParse({ ...row, scope: "RM" }).success).toBe(false);
  });
});

describe("forecast history request/query/param", () => {
  test("finalize request requires month, year and horizon", () => {
    expect(
      RequestForecastHistorySchema.safeParse({ scope: "RM", month: 10, year: 2026, horizon: 4 })
        .success,
    ).toBe(true);
    expect(
      RequestForecastHistorySchema.safeParse({ scope: "RM", month: 10, year: 2026 }).success,
    ).toBe(false);
    expect(
      RequestForecastHistorySchema.safeParse({ scope: "RM", month: 10, year: 1999, horizon: 4 })
        .success,
    ).toBe(false);
  });

  test("query parses URL strings without coercion helpers on the boundary", () => {
    const parsed = QueryForecastHistorySchema.parse({
      scope: "FG_GENERAL",
      year: "2026",
      month: "10",
      page: "2",
      take: "50",
    });
    expect(parsed.year).toBe(2026);
    expect(parsed.page).toBe(2);
  });

  test("param requires a UUID archive id", () => {
    expect(
      ParamForecastHistorySchema.safeParse({
        archive_id: "11111111-1111-1111-1111-111111111111",
      }).success,
    ).toBe(true);
    expect(ParamForecastHistorySchema.safeParse({ archive_id: "not-a-uuid" }).success).toBe(false);
  });
});

describe("captured BOM provenance", () => {
  test("retains optional period and recipe lineage while accepting old rows", async () => {
    const { ForecastArchiveRecipeLineSchema, ForecastArchiveRmContributionSchema } = await import("./history-payload.schema.js");
    const line = { rm_id: "rm-1", rm_slug: "rm-one", rm_code: null, rm_name: "RM", quantity: 0.5, size_factor: 2 };
    expect(ForecastArchiveRecipeLineSchema.safeParse(line).success).toBe(true);
    expect(ForecastArchiveRecipeLineSchema.parse({ ...line, fg_id: "fg-1", fg_slug: "fg-one", use_size_calc: true }).fg_id).toBe("fg-1");
    expect(ForecastArchiveRecipeLineSchema.parse({ ...line, monthly: [{ month: 10, year: 2098, net_quantity: 500, rm_need: 250 }], safety_stock: 12 }).monthly?.[0]?.rm_need).toBe(250);
    expect(ForecastArchiveRecipeLineSchema.safeParse({ ...line, monthly: [{ month: "10", year: 2098, net_quantity: 500, rm_need: 250 }] }).success).toBe(false);
    const contribution = { fg_id: "fg-1", fg_slug: "fg-one", fg_name: "FG", net_quantity: 500, rm_need: 500 };
    expect(ForecastArchiveRmContributionSchema.safeParse(contribution).success).toBe(true);
    expect(ForecastArchiveRmContributionSchema.parse({ ...contribution, month: 12, year: 2098, safety_stock: 12 }).safety_stock).toBe(12);
    expect(ForecastArchiveRmContributionSchema.safeParse({ ...contribution, month: "12" }).success).toBe(false);
    expect(ForecastArchiveRmContributionSchema.safeParse({ ...contribution, safety_stock: -1 }).success).toBe(false);
  });
});
