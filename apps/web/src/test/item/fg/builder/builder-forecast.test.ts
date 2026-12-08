import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { FgBuilderFormSchema, fgBuilderResolver } from "@/features/item/fg/builder/builder.schema";
import { FG_BUILDER_STEPS, FG_BUILDER_STEP_FIELDS, builderStepsFor, stepForError } from "@/features/item/fg/builder/builder.utils";
import {
  ForecastFormSchema, forecastFieldPath, isForecastGroupConflict, toForecastCreateBody, toForecastFormValues,
  toForecastUpdateBody,
} from "@/features/item/fg/builder/builder-forecast";
import { itemRow } from "../../fixtures";

const GROUP_A = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";
const GROUP_B = "1c2d3e4f-5061-4b72-9c83-a4b5c6d7e8f9";

const storedForecast = {
  group: { id: GROUP_A, name: "Gorgeous", role: "MAIN_BOTTLE" as const },
  z_value: 1.96,
  lead_time: 21,
  safety_percentage: 15.5,
};

describe("toForecastFormValues (AC19b)", () => {
  it("starts a new item with the defaults z value 1,65, lead time 30, safety 0, and no group", () => {
    expect(toForecastFormValues(null)).toEqual({ group: null, z_value: "1,65", lead_time: "30", safety_percentage: "0" });
  });

  it("starts an item without a forecast block with the same defaults", () => {
    expect(toForecastFormValues(itemRow())).toEqual({ group: null, z_value: "1,65", lead_time: "30", safety_percentage: "0" });
  });

  it("reads the stored parameters with a decimal comma and the stored group with the loaded version", () => {
    expect(toForecastFormValues(itemRow({ forecast: storedForecast }), 4)).toEqual({
      group: { id: GROUP_A, version: 4, role: "MAIN_BOTTLE" },
      z_value: "1,96",
      lead_time: "21",
      safety_percentage: "15,5",
    });
  });
});

describe("toForecastCreateBody (AC16, AC19b)", () => {
  it("sends the defaults as numbers without a group", () => {
    expect(toForecastCreateBody(toForecastFormValues(null))).toEqual({ group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 });
  });

  it("sends the picked group with its version and role", () => {
    const values = { group: { id: GROUP_B, version: 2, role: "VIAL" as const }, z_value: "2", lead_time: "10", safety_percentage: "7,5" };
    expect(toForecastCreateBody(values)).toEqual({
      group: { id: GROUP_B, version: 2, role: "VIAL" },
      z_value: 2,
      lead_time: 10,
      safety_percentage: 7.5,
    });
  });
});

describe("toForecastUpdateBody (AC16)", () => {
  const baseline = { id: GROUP_A, version: 4, role: "MAIN_BOTTLE" as const };
  const same = { group: { id: GROUP_A, version: 4, role: "MAIN_BOTTLE" as const }, z_value: "1,96", lead_time: "21", safety_percentage: "15,5" };

  it("sends the parameters and no group change while the group and role stay", () => {
    expect(toForecastUpdateBody(same, baseline)).toEqual({ z_value: 1.96, lead_time: 21, safety_percentage: 15.5 });
  });

  it("sends the current and next group when the editor moves the item to another group", () => {
    const next = { ...same, group: { id: GROUP_B, version: 9, role: "VIAL" as const } };
    expect(toForecastUpdateBody(next, baseline).forecast_change).toEqual({
      current: { id: GROUP_A, version: 4 },
      next: { id: GROUP_B, version: 9, role: "VIAL" },
    });
  });

  it("sends the baseline version on both sides when only the role changes", () => {
    const next = { ...same, group: { id: GROUP_A, version: 7, role: "VIAL" as const } };
    expect(toForecastUpdateBody(next, baseline).forecast_change).toEqual({
      current: { id: GROUP_A, version: 4 },
      next: { id: GROUP_A, version: 4, role: "VIAL" },
    });
  });

  it("sends current null when the item had no group, and next null when the editor clears it", () => {
    const joined = toForecastUpdateBody({ ...same, group: { id: GROUP_B, version: 3, role: null } }, null);
    expect(joined.forecast_change).toEqual({ current: null, next: { id: GROUP_B, version: 3, role: null } });
    const cleared = toForecastUpdateBody({ ...same, group: null }, baseline);
    expect(cleared.forecast_change).toEqual({ current: { id: GROUP_A, version: 4 }, next: null });
  });

  it("sends no group change when the baseline version is not loaded", () => {
    expect(toForecastUpdateBody(same, undefined)).not.toHaveProperty("forecast_change");
  });
});

describe("ForecastFormSchema", () => {
  it("accepts the defaults", () => {
    expect(ForecastFormSchema.safeParse(toForecastFormValues(null)).success).toBe(true);
  });

  it.each([
    ["z_value", "0", "Z value harus lebih dari 0"],
    ["z_value", "", "Z value wajib diisi"],
    ["lead_time", "1,5", "Lead time harus bilangan bulat"],
    ["lead_time", "-1", "Lead time tidak boleh negatif"],
    ["safety_percentage", "201", "Persentase safety maksimal 200"],
  ])("refuses %s %j with the shared message", (field, text, message) => {
    const result = ForecastFormSchema.safeParse({ ...toForecastFormValues(null), [field]: text });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: [field], message });
  });

  it("is part of the Builder form only when the form has the value (AC17)", () => {
    const base = {
      sku: "GOR-30", name: "GOR", category: "Parfum", unit: "PCS", status: "ACTIVE", description: "", size: "30", gender: "WOMEN",
      is_others: false,
    } as const;
    expect(FgBuilderFormSchema.safeParse(base).success).toBe(true);
    expect(FgBuilderFormSchema.safeParse({ ...base, forecast: { ...toForecastFormValues(null), z_value: "x" } }).success).toBe(false);
    expect(fgBuilderResolver(false, false)).toBeTypeOf("function");
  });
});

describe("Builder steps with the Forecast step (BR12)", () => {
  it("puts Forecast after Detail", () => {
    expect(FG_BUILDER_STEPS).toEqual(["identitas", "detail", "forecast", "resep", "pembelian", "tinjau"]);
  });

  it("hides the step without the forecast keys (AC17)", () => {
    expect(builderStepsFor(true, false)).toEqual(["identitas", "detail", "resep", "pembelian", "tinjau"]);
    expect(builderStepsFor(false)).toEqual(["identitas", "detail", "pembelian", "tinjau"]);
  });

  it("shows the step with the forecast keys, in either recipe case", () => {
    expect(builderStepsFor(true, true)).toEqual(["identitas", "detail", "forecast", "resep", "pembelian", "tinjau"]);
    expect(builderStepsFor(false, true)).toEqual(["identitas", "detail", "forecast", "pembelian", "tinjau"]);
  });

  it("checks the forecast value on Lanjut and opens the step for its errors", () => {
    expect(FG_BUILDER_STEP_FIELDS.forecast).toEqual(["forecast"]);
    expect(stepForError("forecast")).toBe("forecast");
    expect(stepForError("forecast.group.version")).toBe("forecast");
    expect(stepForError("forecast.z_value")).toBe("forecast");
  });
});

describe("forecastFieldPath (the server paths of a create and an edit)", () => {
  it.each([
    ["forecast.group.id", "forecast.group.id"],
    ["forecast.z_value", "forecast.z_value"],
    ["z_value", "forecast.z_value"],
    ["lead_time", "forecast.lead_time"],
    ["safety_percentage", "forecast.safety_percentage"],
    ["forecast_change.next.version", "forecast.group.version"],
    ["forecast_change.next.id", "forecast.group.id"],
    ["forecast_change.next.role", "forecast.group.role"],
    ["forecast_change.current.version", "forecast.group.version"],
    ["forecast_change", "forecast.group.version"],
    ["sku", "sku"],
  ])("maps %s to %s", (path, mapped) => {
    expect(forecastFieldPath(path)).toBe(mapped);
  });
});

describe("isForecastGroupConflict (AC16)", () => {
  it("is true for a 409 that is not a stale item version or a taken SKU", () => {
    expect(isForecastGroupConflict(new ApiClientError(409, "Versi grup berubah", { code: "CONFLICT" }))).toBe(true);
  });

  it("is false for the item version, the SKU, and other statuses", () => {
    expect(isForecastGroupConflict(new ApiClientError(409, "x", { code: "STALE_VERSION" }))).toBe(false);
    expect(isForecastGroupConflict(new ApiClientError(409, "x", { code: "SKU_TAKEN" }))).toBe(false);
    expect(isForecastGroupConflict(new ApiClientError(422, "x", {}))).toBe(false);
    expect(isForecastGroupConflict(new Error("x"))).toBe(false);
  });
});
