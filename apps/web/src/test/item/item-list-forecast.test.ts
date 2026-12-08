import { describe, expect, it } from "vitest";
import { toItemQuery, toItemReportQuery, countItemFilters } from "@/features/item/components/item-list-state";
import { validateItemListSearch } from "@/features/item/item-search";
import { buildItemImportTemplateCsv } from "@/features/item/import/import-view";

const GROUP_ID = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";

describe("forecast_group_id of the item list (BR12, AC16)", () => {
  const state = validateItemListSearch({ forecast_group_id: GROUP_ID });

  it("goes to the FG list query and the FG report query", () => {
    expect(toItemQuery(state, "fg").forecast_group_id).toBe(GROUP_ID);
    expect(toItemReportQuery(state, "fg").forecast_group_id).toBe(GROUP_ID);
  });

  it("never goes to the RM list: the RM API refuses it", () => {
    expect(toItemQuery(state, "rm")).not.toHaveProperty("forecast_group_id");
    expect(toItemReportQuery(state, "rm")).not.toHaveProperty("forecast_group_id");
  });

  it("accepts none and drops any other text", () => {
    expect(validateItemListSearch({ forecast_group_id: "none" }).forecast_group_id).toBe("none");
    expect(validateItemListSearch({ forecast_group_id: "abc" }).forecast_group_id).toBeUndefined();
  });

  it("counts as a filter", () => {
    expect(countItemFilters({ forecast_group_id: GROUP_ID })).toBe(1);
    expect(countItemFilters({ forecast_group_id: undefined })).toBe(0);
  });
});

describe("FG import template (AC18, BR12)", () => {
  it("ends with the four optional forecast columns; LEAD TIME stays the supplier column", () => {
    const header = buildItemImportTemplateCsv("fg").trim().split(",");
    expect(header.slice(-5)).toEqual(["LEAD TIME", "FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY"]);
  });

  it("gives the RM template no forecast column", () => {
    const header = buildItemImportTemplateCsv("rm").trim().split(",");
    for (const column of ["FORECAST GROUP", "Z VALUE", "FORECAST LEAD TIME", "SAFETY"]) expect(header).not.toContain(column);
  });
});
