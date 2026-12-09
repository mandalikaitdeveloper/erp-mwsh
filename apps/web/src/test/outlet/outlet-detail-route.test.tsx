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

// BR30/AC37: the Outlet detail page keeps its guard, its loader gating, and its empty and error states after the route split (FA01).
const access = vi.hoisted(() => ({ permissions: new Set<string>(), stockError: null as unknown }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => access.permissions.has(key), hasAny: () => false, hasAll: () => false }),
}));
vi.mock("@/features/outlet/use.outlet", () => ({ useOutlet: () => ({ outlet: undefined }) }));
vi.mock("@/features/outlet/stock/use.stock", () => ({
    useOutletStockDetail: () => ({ isLoading: false, data: undefined, error: access.stockError }),
}));
vi.mock("@/features/outlet/stock/components/stock-card", () => ({ OutletStockCard: () => <div>Kartu stok</div> }));

import { Route } from "@/app/(application)/outlet/$slug/index";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";
import { OutletDetail } from "@/features/outlet/components/detail";
import { OutletDetailError, OutletDetailPending } from "@/features/outlet/components/outlet-detail-states";

const USER_ID = "outlet-user";
const search = { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" } as const;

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

// The outlet info query resolves with the given outlet; any other query (the stock) is recorded and never resolves, like `startQuery` expects.
const runLoader = async (permissions: PermissionKey[], deletedAt: Date | null) => {
  const run = Route.options.loader;
  if (typeof run !== "function") throw new Error("Expected loader");
  const queryClient = recordingQueryClient();
  const infoKey = JSON.stringify(outletQueries.detail("o1").queryKey);
  const started: unknown[][] = [];
  const info: unknown[][] = [];
  vi.spyOn(queryClient, "query").mockImplementation(((options: { queryKey: unknown[] }) => {
    if (JSON.stringify(options.queryKey) === infoKey) {
      info.push(options.queryKey);
      return Promise.resolve({ deleted_at: deletedAt });
    }
    started.push(options.queryKey);
    return new Promise(() => {});
  }) as never);
  await run({ context: { store: storeWith(permissions), queryClient }, params: { slug: "o1" }, deps: { search } } as never);
  return { started, info };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  access.permissions = new Set();
  access.stockError = null;
});

describe("outlet detail route guard", () => {
  it("redirects a user with neither the outlet read nor the stock read key", () => {
    expect(() => beforeLoad([])).toThrow();
  });

  it("passes a user with either key", () => {
    expect(() => beforeLoad([PERMISSIONS.outlet.read])).not.toThrow();
    expect(() => beforeLoad([PERMISSIONS.outlet.stockRead])).not.toThrow();
  });
});

describe("outlet detail route loader", () => {
  it("loads the outlet and starts the stock for a user with both keys and a live outlet", async () => {
    const { started, info } = await runLoader([PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead], null);
    expect(info).toHaveLength(1);
    expect(started).toEqual([outletStockQueries.detail(USER_ID, "o1", search).queryKey]);
  });

  it("skips the stock for a trashed outlet", async () => {
    const { started } = await runLoader([PERMISSIONS.outlet.read, PERMISSIONS.outlet.stockRead], new Date("2026-11-01"));
    expect(started).toEqual([]);
  });

  it("starts only the stock for a stock-only user and never reads the outlet info", async () => {
    const { started, info } = await runLoader([PERMISSIONS.outlet.stockRead], null);
    expect(info).toEqual([]);
    expect(started).toHaveLength(1);
  });

  it("starts nothing for an info-only user", async () => {
    const { started, info } = await runLoader([PERMISSIONS.outlet.read], null);
    expect(info).toEqual([outletQueries.detail("o1").queryKey]);
    expect(started).toEqual([]);
  });
});

describe("outlet detail page states", () => {
  it("shows the stock card for a stock-only user", () => {
    access.permissions = new Set([PERMISSIONS.outlet.stockRead]);
    render(<OutletDetail slug="o1" query={search} navigate={() => undefined} />);
    expect(screen.getByText("Kartu stok")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Kembali ke Daftar/ }).getAttribute("href")).toBe("/outlet/stock");
  });

  it("shows the empty state when a stock-only user meets a 404", () => {
    access.permissions = new Set([PERMISSIONS.outlet.stockRead]);
    access.stockError = new ApiClientError(404, "Not found");
    render(<OutletDetail slug="gone" query={search} navigate={() => undefined} />);
    expect(screen.getByText("Outlet tidak ditemukan")).toBeTruthy();
    expect(screen.queryByText("Kartu stok")).toBeNull();
  });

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
