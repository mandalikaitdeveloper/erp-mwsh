/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { Route as FgBuilderRoute } from "@/app/(application)/item/fg/builder/index";
import { PERMISSIONS } from "@/shared/permissions";
import { GOR_ID } from "../../fixtures";

function storeWith(permissions: string[] | null) {
  const store = createStore();
  if (permissions) {
    store.set(currentUserAtom, {
      id: "fg-builder-guard-user",
      email: "fg-builder-guard@test.local",
      status: "ACTIVE",
      role: "staff",
      permissions,
      profile: { first_name: "Builder", last_name: null, photo: null },
    });
  }
  return store;
}

type Store = ReturnType<typeof createStore>;

// The router calls validateSearch, then beforeLoad with the validated search (FS01).
const validate = (raw: Record<string, unknown>) =>
  (FgBuilderRoute.options.validateSearch as (search: Record<string, unknown>) => { id?: string })(raw);

const guard = (store: Store, search: { id?: string }) =>
  (FgBuilderRoute.options.beforeLoad as (args: { context: { store: Store }; search: { id?: string } }) => void)({
    context: { store },
    search,
  });

const WRITE = PERMISSIONS.item.fgWrite;
const READ = PERMISSIONS.item.fgRead;

describe("FQ04 FG Builder route guard (create and edit)", () => {
  it("lets a user with item:fg:write open create", () => {
    expect(() => guard(storeWith([WRITE]), {})).not.toThrow();
  });

  it("refuses create for a user without item:fg:write", () => {
    expect(() => guard(storeWith([READ]), {})).toThrow();
  });

  it("refuses edit for a write-only user without item:fg:read", () => {
    expect(() => guard(storeWith([WRITE]), { id: GOR_ID })).toThrow();
  });

  it("lets a user with item:fg:read and item:fg:write open edit", () => {
    expect(() => guard(storeWith([READ, WRITE]), { id: GOR_ID })).not.toThrow();
  });

  it("refuses edit for a read-only user without item:fg:write", () => {
    expect(() => guard(storeWith([READ]), { id: GOR_ID })).toThrow();
  });

  it("drops an invalid id so the page opens in create mode", () => {
    expect(validate({ id: "bukan-guid" })).toEqual({});
    expect(() => guard(storeWith([WRITE]), validate({ id: "bukan-guid" }))).not.toThrow();
  });

  it("keeps a valid id in the validated search", () => {
    expect(validate({ id: GOR_ID })).toEqual({ id: GOR_ID });
  });

  it("does not redirect before the user is loaded (bootstrap race)", () => {
    expect(() => guard(storeWith(null), { id: GOR_ID })).not.toThrow();
  });
});
