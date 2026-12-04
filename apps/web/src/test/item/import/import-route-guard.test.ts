/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { Route as FgImportRoute } from "@/app/(application)/item/fg/import/index";
import { Route as RmImportRoute } from "@/app/(application)/item/rm/import/index";
import { PERMISSIONS } from "@/shared/permissions";

function storeWith(permissions: string[] | null) {
  const store = createStore();
  if (permissions) {
    store.set(currentUserAtom, {
      id: "item-import-guard-user",
      email: "item-import-guard@test.local",
      status: "ACTIVE",
      role: "staff",
      permissions,
      profile: { first_name: "Item", last_name: null, photo: null },
    });
  }
  return store;
}

// The route guard reads the store from the router context, as the router does.
const guard = (route: { options: { beforeLoad?: unknown } }, store: ReturnType<typeof createStore>) =>
  (route.options.beforeLoad as (args: { context: { store: typeof store } }) => void)({ context: { store } });

describe("FQ04 item import route guards (BR14)", () => {
  it("lets a user with item:rm:read into /item/rm/import", () => {
    expect(() => guard(RmImportRoute, storeWith([PERMISSIONS.item.rmRead]))).not.toThrow();
  });

  it("redirects a user without item:rm:read away from /item/rm/import", () => {
    expect(() => guard(RmImportRoute, storeWith([PERMISSIONS.item.fgRead]))).toThrow();
  });

  it("lets a user with item:fg:read into /item/fg/import", () => {
    expect(() => guard(FgImportRoute, storeWith([PERMISSIONS.item.fgRead]))).not.toThrow();
  });

  it("redirects a user with only item:rm:read away from /item/fg/import", () => {
    expect(() => guard(FgImportRoute, storeWith([PERMISSIONS.item.rmRead]))).toThrow();
  });

  it("does not redirect before the user is loaded (bootstrap race)", () => {
    expect(() => guard(FgImportRoute, storeWith(null))).not.toThrow();
  });
});
