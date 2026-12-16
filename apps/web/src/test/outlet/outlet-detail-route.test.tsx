/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { recordingQueryClient } from "@/test/lib/loader-probe";

// BR11/AC15: the Outlet detail page guards on outlet:read only, prefetches only the outlet info, and has no stock search or stock card (FA01).
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({ has: () => false, hasAny: () => false, hasAll: () => false }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({ useOutlet: () => ({ outlet: undefined }) }));

import { Route } from "@/app/(application)/outlet/$slug/index";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { OutletDetailError, OutletDetailPending } from "@/features/outlet/components/outlet-detail-states";

const USER_ID = "outlet-user";

const storeWith = (permissions: PermissionKey[]) => {
  const user: AuthUser = {
    id: USER_ID,
    email: "outlet@example.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Outlet", last_name: null, photo: null },
  };
  const store = createStore();
  store.set(currentUserAtom, user);
  return store;
};

const beforeLoad = (permissions: PermissionKey[]) => {
  const run = Route.options.beforeLoad;
  if (typeof run !== "function") throw new Error("Expected beforeLoad");
  return run({ context: { store: storeWith(permissions) } } as never);
};

// The outlet info query resolves with the given outlet; any other query is recorded and never resolves, like `startQuery` expects.
const runLoader = async (permissions: PermissionKey[]) => {
  const run = Route.options.loader;
  if (typeof run !== "function") throw new Error("Expected loader");
  const queryClient = recordingQueryClient();
  const infoKey = JSON.stringify(outletQueries.detail("o1").queryKey);
  const started: unknown[][] = [];
  const info: unknown[][] = [];
  vi.spyOn(queryClient, "query").mockImplementation(((options: { queryKey: unknown[] }) => {
    if (JSON.stringify(options.queryKey) === infoKey) {
      info.push(options.queryKey);
      return Promise.resolve({ deleted_at: null });
    }
    started.push(options.queryKey);
    return new Promise(() => {});
  }) as never);
  await run({ context: { store: storeWith(permissions), queryClient }, params: { slug: "o1" } } as never);
  return { started, info };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("outlet detail route guard", () => {
  it("redirects a user with no key", () => {
    expect(() => beforeLoad([])).toThrow();
  });

  it("redirects a user with outlet:item-stock:read only (AC15)", () => {
    expect(() => beforeLoad([PERMISSIONS.outlet.itemStockRead])).toThrow();
  });

  it("passes a user with outlet:read", () => {
    expect(() => beforeLoad([PERMISSIONS.outlet.read])).not.toThrow();
    expect(() => beforeLoad([PERMISSIONS.outlet.read, PERMISSIONS.outlet.itemStockRead])).not.toThrow();
  });
});

describe("outlet detail route has no stock search and no stock prefetch (BR11)", () => {
  it("declares no search schema", () => {
    expect(Route.options.validateSearch).toBeUndefined();
  });

  it("loads only the outlet info, for a user with both keys", async () => {
    const { started, info } = await runLoader([PERMISSIONS.outlet.read, PERMISSIONS.outlet.itemStockRead]);
    expect(info).toEqual([outletQueries.detail("o1").queryKey]);
    expect(started).toEqual([]);
  });

  it("loads only the outlet info, for an info-only user", async () => {
    const { started, info } = await runLoader([PERMISSIONS.outlet.read]);
    expect(info).toEqual([outletQueries.detail("o1").queryKey]);
    expect(started).toEqual([]);
  });
});

describe("outlet detail route states", () => {
  it("the route error component tells a 404 from another failure and links back to the list", () => {
    const { unmount } = render(<OutletDetailError error={new ApiClientError(404, "Not found")} />);
    expect(screen.getByText("Outlet tidak ditemukan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Daftar" }).getAttribute("href")).toBe("/outlet");
    unmount();
    render(<OutletDetailError error={new Error("boom")} />);
    expect(screen.getByText("Gagal memuat data outlet")).toBeTruthy();
  });

  it("the pending component renders its placeholder", () => {
    const { container } = render(<OutletDetailPending />);
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });
});
