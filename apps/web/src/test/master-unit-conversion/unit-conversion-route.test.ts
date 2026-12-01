import { expect, it } from "vitest";
import { parseUnitSearch, Route } from "@/app/(application)/master/unit/index";
it("keeps conversion search separate from unit loader dependencies", () => {
  const a = parseUnitSearch({ search: "KG", conversion_search: "PACK" });
  const b = parseUnitSearch({ search: "KG", conversion_search: "PCS" });
  expect(a.conversion_search).toBe("PACK");
  const deps = Route.options.loaderDeps;
  if (!deps) throw new Error("Missing loader dependencies");
  expect(deps({ search: a })).toEqual(deps({ search: b }));
});
