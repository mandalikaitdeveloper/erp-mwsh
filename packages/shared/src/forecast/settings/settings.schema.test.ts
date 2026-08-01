import { describe, expect, test } from "bun:test";
import {
  ForecastMethodEnumSchema,
  ForecastRoleEnumSchema,
  QueryForecastSettingsHistorySchema,
  QueryForecastSettingsSchema,
  RequestForecastGroupSchema,
  RequestForecastPercentageSchema,
  RequestForecastSettingSchema,
  ResponseForecastPercentageSlotSchema,
} from "./index.ts";

describe("Forecast Settings contracts", () => {
  test("accepts MODEL and rejects PERCENTAGE for global updates", () => {
    expect(ForecastMethodEnumSchema.parse("MODEL")).toBe("MODEL");
    expect(ForecastMethodEnumSchema.parse("PERCENTAGE")).toBe("PERCENTAGE");
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "PERCENTAGE",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
    }).success).toBe(false);
  });

  test("validates windows, roles, and nullable ACUAN", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 1,
      safety_window_months: 12,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 13,
      safety_window_months: 4,
    }).success).toBe(false);
    expect(ForecastRoleEnumSchema.parse("ANCHOR")).toBe("ANCHOR");
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      is_others: false,
      members: [{
        fg_slug: "fg-100",
        role: null,
        mirror_source_fg_slug: null,
        reference_distribution_percentage: null,
        distribution_percentage: 0,
      }],
    }).success).toBe(true);
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      is_others: false,
      members: [{
        fg_slug: "fg-100",
        role: "ANCHOR",
        mirror_source_fg_slug: null,
        reference_distribution_percentage: 101,
        distribution_percentage: 0,
      }],
    }).success).toBe(false);
  });

  test("distinguishes growth zero from missing and rejects duplicate months", () => {
    expect(ResponseForecastPercentageSlotSchema.parse({
      year: 2026,
      month: 1,
      value: 0,
      updated_by: null,
      updated_at: null,
    }).value).toBe(0);
    expect(RequestForecastPercentageSchema.parse({
      year: 2026,
      values: [{ month: 1, value: null }],
    }).values[0]?.value).toBeNull();
    expect(RequestForecastPercentageSchema.safeParse({
      year: 2026,
      values: [{ month: 1, value: 1 }, { month: 1, value: 2 }],
    }).success).toBe(false);
  });

  test("normalizes search and enforces pagination and year bounds", () => {
    expect(QueryForecastSettingsHistorySchema.parse({ search: "  " }).search).toBeUndefined();
    expect(QueryForecastSettingsHistorySchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryForecastSettingsSchema.safeParse({ year: 1999 }).success).toBe(false);
    expect(QueryForecastSettingsSchema.parse({ year: 2026 }).year).toBe(2026);
  });
});
