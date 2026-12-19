import { describe, expect, it } from "vitest";
import {
  SIDEBAR_GROUPS, type SidebarItemConfig,
} from "@/components/layout/sidebar.config";
import { navigationTarget } from "@/components/layout/navigation-target";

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

  it("builds no special navigation search for a recipe url", () => {
    expect(navigationTarget({ url: "/forecast/recipe" }, "/forecast", { horizon: 12 })?.search).toBeUndefined();
  });
});
