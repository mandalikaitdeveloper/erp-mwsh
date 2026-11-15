import { describe, expect, test } from "bun:test";
import { ResponseForecastFgOptionSchema } from "./settings/fg-option.schema.js";
import { ResponseForecastRmSchema } from "./rm/rm-forecast.schema.js";
import { ResponseRmPlanningSchema } from "./rm/rm-planning.schema.js";

describe("forecast item fields (IM3, IM13)", () => {
  const option = {
    fg_slug: "fg-1", fg_code: "FG-1", fg_name: "Rose", status: "ACTIVE",
    reference_distribution_percentage: null, distribution_percentage: 10, safety_percentage: 5,
  };

  test("the FG option status is an ItemStatus", () => {
    expect(ResponseForecastFgOptionSchema.safeParse(option).success).toBe(true);
    expect(ResponseForecastFgOptionSchema.safeParse({ ...option, status: "NEW_LAUNCHING" }).success).toBe(true);
    expect(ResponseForecastFgOptionSchema.safeParse({ ...option, status: "FAVOURITE" }).success).toBe(false);
    expect(ResponseForecastFgOptionSchema.safeParse({ ...option, status: "PENDING" }).success).toBe(false);
  });

  test("the RM forecast row has no paired FG stock (PS1 removed, IM13)", () => {
    expect(ResponseForecastRmSchema.shape).not.toHaveProperty("paired_fg_stock");
  });

  test("the RM planning anchor has no paired FG stock (anchor group BR8: member stock = item balance)", () => {
    const anchor = ResponseRmPlanningSchema.shape.anchor.unwrap().unwrap();
    expect(anchor.shape).not.toHaveProperty("paired_fg_stock");
  });
});
