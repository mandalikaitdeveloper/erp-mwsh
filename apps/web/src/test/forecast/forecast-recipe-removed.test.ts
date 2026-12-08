import { describe, expect, it } from "vitest";
import {
  SIDEBAR_GROUPS, filterSidebarGroups, type PermPredicate, type SidebarItemConfig,
} from "@/components/layout/sidebar.config";
import { navigationTarget } from "@/components/layout/navigation-target";
import { PERMISSIONS } from "@/shared/permissions";

const canFrom = (perms: string[]): PermPredicate => (perm) => (Array.isArray(perm) ? perm : [perm]).some((key) => perms.includes(key));

function leaves(items: SidebarItemConfig[]): SidebarItemConfig[] {
  return items.flatMap((item) => [item, ...leaves(item.items ?? [])]);
}

// S8 BR16, AC22: the old recipe screens under Forecast are gone, so the menu has no entry for them.
describe("Forecast menu without the old recipe (BR16, AC22)", () => {
  const all = SIDEBAR_GROUPS.flatMap((group) => leaves(group.items));

  it("has no item that links to /forecast/recipe", () => {
    expect(all.filter((item) => item.url?.startsWith("/forecast/recipe"))).toEqual([]);
    expect(all.filter((item) => item.title === "Resep (BOM) (Lama)")).toEqual([]);
  });

  it("lists Forecast, Forecast Others, and Sales Analytics under Forecast FG", () => {
    const group = all.find((item) => item.title === "Forecast FG");
    expect(group?.items?.map((item) => item.title)).toEqual(["Forecast", "Forecast Others", "Sales Analytics"]);
  });

  it("does not show Forecast FG for a user who holds only the old recipe key", () => {
    const groups = filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.forecastRecipe.read]));
    expect(leaves(groups.flatMap((group) => group.items)).some((item) => item.title === "Forecast FG")).toBe(false);
  });

  it("builds no special navigation search for a recipe url", () => {
    expect(navigationTarget({ url: "/forecast/recipe" }, "/forecast", { horizon: 12 })?.search).toBeUndefined();
  });
});
