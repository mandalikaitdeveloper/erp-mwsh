// @vitest-environment jsdom
import { createStore } from "jotai";
import { expect, it } from "vitest";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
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

const storeWith = (permissions: PermissionKey[]) => {
  const user: AuthUser = {
    id: "unit-user",
    email: "unit@example.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Unit", last_name: null, photo: null },
  };
  const store = createStore();
  store.set(currentUserAtom, user);
  return store;
};

it("keeps the unit read permission guard on the route (AB10)", () => {
  const beforeLoad = Route.options.beforeLoad;
  if (typeof beforeLoad !== "function") throw new Error("Expected beforeLoad");
  expect(() => beforeLoad({ context: { store: storeWith([]) } } as never)).toThrow();
  expect(() => beforeLoad({ context: { store: storeWith([PERMISSIONS.master.unitRead]) } } as never)).not.toThrow();
});
