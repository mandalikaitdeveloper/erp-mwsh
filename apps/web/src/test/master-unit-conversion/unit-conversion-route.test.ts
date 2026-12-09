import { expect, it } from "vitest";
import { parseUnitSearch } from "@/features/master/unit/unit-search";
import { Route } from "@/app/(application)/master/unit/index";
it("keeps conversion search separate from unit loader dependencies", () => {
  const a = parseUnitSearch({ search: "KG", conversion_search: "PACK" });
  const b = parseUnitSearch({ search: "KG", conversion_search: "PCS" });
  expect(a.conversion_search).toBe("PACK");
  const deps = Route.options.loaderDeps;
  if (!deps) throw new Error("Missing loader dependencies");
  expect(deps({ search: a })).toEqual(deps({ search: b }));
});

it("normalizes conversion panel and id together", () => {
  expect(parseUnitSearch({ panel: "edit" }).panel).toBeUndefined();
  expect(parseUnitSearch({ panel: "create", id: 3 }).id).toBeUndefined();
  expect(parseUnitSearch({ id: 3 }).id).toBeUndefined();
  expect(parseUnitSearch({ panel: "edit", id: 3 })).toMatchObject({ panel: "edit", id: 3 });
});

it("keeps the unit read permission guard on the route (AB10)", () => {
  expect(Route.options.beforeLoad).toBeTypeOf("function");
});
