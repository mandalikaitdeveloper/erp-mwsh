/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { Route as FgBuilderRedirectRoute } from "@/app/(application)/item/fg/builder/index";
import { Route as FgListRoute } from "@/app/(application)/item/fg/index";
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
type PanelSearch = { panel?: "create" | "edit"; id?: string };

// The router calls validateSearch, then beforeLoad with the validated search (FS01).
const validate = (raw: Record<string, unknown>) =>
  (FgListRoute.options.validateSearch as (search: Record<string, unknown>) => PanelSearch)(raw);

const guard = (store: Store, search: PanelSearch) =>
  (FgListRoute.options.beforeLoad as (args: { context: { store: Store }; search: PanelSearch }) => void)({
    context: { store },
    search,
  });

/** The redirect of the old builder route. The router validates the search first, then runs beforeLoad. */
function redirectOf(raw: Record<string, unknown>) {
  const validateSearch = FgBuilderRedirectRoute.options.validateSearch as (search: Record<string, unknown>) => { id?: string };
  const beforeLoad = FgBuilderRedirectRoute.options.beforeLoad as (args: { context: unknown; search: { id?: string } }) => void;
  try {
    beforeLoad({ context: {}, search: validateSearch(raw) });
  } catch (thrown) {
    return (thrown as { options: { to: string; search: PanelSearch } }).options;
  }
  throw new Error("The old builder route did not redirect.");
}

const WRITE = PERMISSIONS.item.fgWrite;
const READ = PERMISSIONS.item.fgRead;

describe("FQ04 FG list panel guard (create and edit)", () => {
  it("lets a user with item:fg:read open the list without a panel", () => {
    expect(() => guard(storeWith([READ]), {})).not.toThrow();
  });

  it("lets a user with item:fg:write open the create panel", () => {
    expect(() => guard(storeWith([READ, WRITE]), { panel: "create" })).not.toThrow();
  });

  it("refuses the create panel for a user without item:fg:write", () => {
    expect(() => guard(storeWith([READ]), { panel: "create" })).toThrow();
  });

  it("refuses the edit panel for a write-only user without item:fg:read", () => {
    expect(() => guard(storeWith([WRITE]), { panel: "edit", id: GOR_ID })).toThrow();
  });

  it("lets a user with item:fg:read and item:fg:write open the edit panel", () => {
    expect(() => guard(storeWith([READ, WRITE]), { panel: "edit", id: GOR_ID })).not.toThrow();
  });

  it("refuses the edit panel for a read-only user without item:fg:write", () => {
    expect(() => guard(storeWith([READ]), { panel: "edit", id: GOR_ID })).toThrow();
  });

  it("does not redirect before the user is loaded (bootstrap race)", () => {
    expect(() => guard(storeWith(null), { panel: "edit", id: GOR_ID })).not.toThrow();
  });

  // The validated search also holds the list filters (defaults included); the panel keys are checked alone.
  it("keeps a valid edit panel id in the validated search", () => {
    expect(validate({ panel: "edit", id: GOR_ID })).toMatchObject({ panel: "edit", id: GOR_ID });
  });

  it("opens no panel for an edit without a valid id", () => {
    const search = validate({ panel: "edit", id: "bukan-guid" });
    expect(search.panel).toBeUndefined();
    expect(search.id).toBeUndefined();
    expect(() => guard(storeWith([READ]), search)).not.toThrow();
  });

  it("opens the create panel from panel=create and ignores an id", () => {
    const search = validate({ panel: "create", id: GOR_ID });
    expect(search.panel).toBe("create");
    expect(search.id).toBeUndefined();
  });

  it("drops an unknown panel value", () => {
    expect(validate({ panel: "hapus" }).panel).toBeUndefined();
  });
});

describe("old FG Builder route redirects (ui.md → FG Builder)", () => {
  it("sends /item/fg/builder to the create panel", () => {
    const target = redirectOf({});
    expect(target.to).toBe("/item/fg");
    expect(target.search).toMatchObject({ panel: "create" });
  });

  it("sends /item/fg/builder?id=<id> to the edit panel of that item", () => {
    const target = redirectOf({ id: GOR_ID });
    expect(target.to).toBe("/item/fg");
    expect(target.search).toMatchObject({ panel: "edit", id: GOR_ID });
  });

  it("sends an invalid id to the create panel, as the old route did", () => {
    const target = redirectOf({ id: "bukan-guid" });
    expect(target.to).toBe("/item/fg");
    expect(target.search).toMatchObject({ panel: "create" });
    expect(target.search.id).toBeUndefined();
  });
});
