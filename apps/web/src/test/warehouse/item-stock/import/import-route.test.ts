/** @vitest-environment jsdom */
import type { SearchSchemaInput } from "@tanstack/react-router";
import { createMemoryHistory, createRouter, isRedirect } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as FgImportRoute } from "@/app/(application)/warehouse/item-stock/fg/import";
import { Route as RmImportRoute } from "@/app/(application)/warehouse/item-stock/rm/import";

// The router tests load the real route tree. The shell guard gets its user from the store, so /me is mocked.
let meUser: AuthUser;
vi.mock("@/features/auth/auth.queries", () => ({
  authQueries: {
    me: (token: string) => ({
      queryKey: ["auth", "me", token],
      queryFn: () => Promise.resolve({ account: meUser }),
    }),
  },
}));
vi.mock("@/features/auth/auth.service", () => ({
  refresh: vi.fn(() => Promise.reject(new ApiClientError(401, "No session"))),
  logout: vi.fn(() => Promise.resolve()),
}));

import { routeTree } from "@/routeTree.gen";

const { itemStockFgRead, itemStockFgWrite, itemStockRmRead, itemStockRmWrite } = PERMISSIONS.warehouse;
const IMPORT_ID = "c5b5e331-dce0-43cf-94cc-2eb376fa4d90";

type ImportRoute = typeof FgImportRoute | typeof RmImportRoute;
// label, route, URL, write key of this type, read key of this type, write key of the other type
const ROUTES: ReadonlyArray<readonly [string, ImportRoute, string, PermissionKey, PermissionKey, PermissionKey]> = [
  ["FG", FgImportRoute, "/warehouse/item-stock/fg/import", itemStockFgWrite, itemStockFgRead, itemStockRmWrite],
  ["RM", RmImportRoute, "/warehouse/item-stock/rm/import", itemStockRmWrite, itemStockRmRead, itemStockFgWrite],
];

function userWith(permissions: PermissionKey[]): AuthUser {
  return {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
  };
}

beforeEach(() => {
  meUser = userWith([]);
});

/** The validateSearch of a route with a raw URL search. */
function validateSearchOf(route: ImportRoute, raw: Record<string, unknown>): Record<string, unknown> {
  const validate = route.options.validateSearch;
  if (typeof validate !== "function") throw new Error("Expected the import validateSearch function");
  return validate(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
}

// Returns the redirect options when the guard redirects, or `null` when it passes.
function redirectOf(run: () => void): { to?: string } | null {
  try {
    run();
  } catch (error) {
    if (isRedirect(error)) return error.options;
    throw error;
  }
  return null;
}

/** Calls the guard of a route as the router does. The guard reads only the store from the context. */
function runBeforeLoad(route: ImportRoute, store: ReturnType<typeof createStore>): void {
  const beforeLoad = route.options.beforeLoad;
  if (typeof beforeLoad !== "function") throw new Error("Expected the import beforeLoad function");
  // reason: the router passes a full context; the guard reads only the store, so the other fields are left out.
  beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}

function storeOf(permissions: PermissionKey[]) {
  const store = createStore();
  store.set(currentUserAtom, userWith(permissions));
  return store;
}

describe.each(ROUTES)("%s import route guard (AC72, AC85, FQ04)", (
  _label,
  route,
  _url,
  writeKey,
  readKey,
  otherWrite,
) => {
  it("does not throw while no user is loaded, so the bootstrap race does not redirect", () => {
    expect(() => runBeforeLoad(route, createStore())).not.toThrow();
  });

  it("passes a user with the write key of this type", () => {
    expect(() => runBeforeLoad(route, storeOf([readKey, writeKey]))).not.toThrow();
  });

  it("redirects a user with only the read key of this type", () => {
    expect(redirectOf(() => runBeforeLoad(route, storeOf([readKey])))).toMatchObject({ to: "/" });
  });

  it("redirects a user with only the write key of the other type", () => {
    expect(redirectOf(() => runBeforeLoad(route, storeOf([otherWrite])))).toMatchObject({ to: "/" });
  });

  it("redirects a user with no stock key", () => {
    expect(redirectOf(() => runBeforeLoad(route, storeOf([])))).toMatchObject({ to: "/" });
  });
});

describe.each(ROUTES)("%s import route validateSearch (AC76)", (_label, route) => {
  it("keeps an import_id that is a UUID", () => {
    expect(validateSearchOf(route, { import_id: IMPORT_ID })).toEqual({ import_id: IMPORT_ID });
  });

  it.each(["abc", "", 7, null])("drops an import_id of %j but keeps the key", (value) => {
    expect(validateSearchOf(route, { import_id: value })).toStrictEqual({ import_id: undefined });
  });

  it("drops a key that the route does not know", () => {
    expect(validateSearchOf(route, { import_id: IMPORT_ID, foo: "bar" })).not.toHaveProperty("foo");
  });
});

/** Loads the real route tree at the URL. The signed-in user holds the keys given. */
async function loadAt(url: string, permissions: PermissionKey[]) {
  const account = userWith(permissions);
  meUser = account;
  const store = createStore();
  store.set(accessTokenAtom, "session-token");
  store.set(currentUserAtom, account);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient, store },
  });
  await router.load();
  return router.state.matches.at(-1);
}

describe.each(ROUTES)("%s import route in the route tree", (_label, route, url, writeKey, readKey) => {
  it("opens the import page, not the item route, at its own URL", async () => {
    const leaf = await loadAt(`${url}?import_id=${IMPORT_ID}`, [readKey, writeKey]);

    expect(leaf?.routeId).toBe(route.id);
    expect(leaf?.search).toEqual({ import_id: IMPORT_ID });
  });

  it("overrides an invalid import_id of the URL in the search of the page (the parent search would leak)", async () => {
    const leaf = await loadAt(`${url}?import_id=abc`, [readKey, writeKey]);

    expect(leaf?.routeId).toBe(route.id);
    expect(leaf?.search).toHaveProperty("import_id", undefined);
    expect((leaf?.search as Record<string, unknown>).import_id).toBeUndefined();
  });

  it("sends a user with only the read key away from the import page", async () => {
    const leaf = await loadAt(url, [readKey]);

    expect(leaf?.routeId).not.toBe(route.id);
  });
});
