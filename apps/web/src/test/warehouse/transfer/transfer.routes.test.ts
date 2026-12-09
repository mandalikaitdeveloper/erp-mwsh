/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
const routerMock = vi.hoisted(() => ({ invalidate: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return { ...actual, Link: ({ to, children }: { to: string; children: ReactNode }) => createElement("a", { href: to }, children), useRouter: () => routerMock };
});
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";

import { PERMISSIONS } from "@/shared/permissions";
import { Route as listRoute } from "@/app/(application)/warehouse/transfer/index";
import { Route as newRoute } from "@/app/(application)/warehouse/transfer/new";
import { Route as detailRoute } from "@/app/(application)/warehouse/transfer/$slug/index";
import { Route as editRoute } from "@/app/(application)/warehouse/transfer/$slug/edit";
import { Route as prepareRoute } from "@/app/(application)/warehouse/transfer/$slug/prepare";
import { Route as receiveRoute } from "@/app/(application)/warehouse/transfer/$slug/receive";
import { warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

type RouteTestOptions = {
  beforeLoad?: (input: never) => unknown;
  validateSearch?: (search: Record<string, unknown>) => unknown;
  loaderDeps?: (input: { search: unknown }) => unknown;
  loader?: (input: never) => Promise<unknown> | unknown;
  component?: unknown;
  errorComponent?: (props: { error: unknown; reset: () => void }) => ReactNode;
};

describe("warehouse transfer routes", () => {
  it("tests unloaded, denied, and individually permitted users on all routes", () => {
    const routes = [
      [listRoute, PERMISSIONS.warehouse.transferRead],
      [newRoute, PERMISSIONS.warehouse.transferWrite],
      [detailRoute, PERMISSIONS.warehouse.transferRead],
      [editRoute, PERMISSIONS.warehouse.transferWrite],
      [prepareRoute, PERMISSIONS.warehouse.transferPrepare],
      [receiveRoute, PERMISSIONS.warehouse.transferReceive],
    ] as const;

    for (const [route, permission] of routes) {
      const options = route.options as unknown as RouteTestOptions;
      const store = createStore();
      const context = { store };
      expect(() => options.beforeLoad?.({ context } as never)).not.toThrow();
      store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [], profile: { first_name: "Staff", last_name: null, photo: null } });
      expect(() => options.beforeLoad?.({ context } as never)).toThrow();
      store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [permission], profile: { first_name: "Staff", last_name: null, photo: null } });
      expect(() => options.beforeLoad?.({ context } as never)).not.toThrow();
      if (route === detailRoute) {
        store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferSend], profile: { first_name: "Staff", last_name: null, photo: null } });
        expect(() => options.beforeLoad?.({ context } as never)).not.toThrow();
      }
    }
  });

  it("validates search and prefetches route data through QueryClient", async () => {
    const query = vi.fn().mockResolvedValue({});
    const context = { store: {}, queryClient: { query } };
    const listOptions = listRoute.options as unknown as RouteTestOptions;
    expect(listOptions.validateSearch?.({ status_group: "all" })).toMatchObject({ status_group: "all" });
    const parsed = listOptions.validateSearch?.({ status_group: "in_transit", page: 2 });
    expect(parsed).toMatchObject({ status_group: "in_transit", page: 2 });
    expect(listOptions.loaderDeps?.({ search: parsed })).toEqual({ search: parsed });
    expect(listOptions.validateSearch?.({ status_group: "unknown", page: 2 })).toMatchObject({ page: 2 });
    expect(listOptions.validateSearch?.({ page: 0 })).toMatchObject({ page: 1 });

    const routes = [listRoute, newRoute, detailRoute, editRoute, prepareRoute, receiveRoute];
    expect((newRoute.options as unknown as RouteTestOptions).validateSearch?.({ source: "gudang-a" })).toEqual({ source: "gudang-a" });
    for (const route of [detailRoute, editRoute, prepareRoute, receiveRoute]) expect((route.options as unknown as RouteTestOptions).validateSearch).toBeUndefined();
    for (const route of routes) {
      const options = route.options as unknown as RouteTestOptions;
      expect(options.loader).toBeTypeOf("function");
      expect(options.component).toBeTypeOf("function");
      query.mockClear();
      await options.loader?.({ context, deps: { search: {} }, params: { slug: "trf-1" } } as never);
      expect(query).toHaveBeenCalledTimes(route === editRoute ? 2 : 1);
      expect(query.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ staleTime: "static" }));
      const queryKeys = query.mock.calls.map((call) => (call[0] as { queryKey: unknown }).queryKey);
      if (route === listRoute) expect(queryKeys).toEqual([warehouseTransferKeys.list({ status_group: "my_tasks" })]);
      if (route === newRoute) expect(queryKeys).toEqual([warehouseTransferKeys.warehouses({ purpose: "source" })]);
      if (route === detailRoute || route === prepareRoute || route === receiveRoute) expect(queryKeys).toEqual([warehouseTransferKeys.detail("trf-1")]);
      if (route === editRoute) expect(queryKeys).toEqual([warehouseTransferKeys.detail("trf-1"), warehouseTransferKeys.warehouses({ purpose: "source" })]);
    }
  });

  it("starts the transfer list without waiting, keeps the status_group mapping, and has no dead pendingComponent (BR1, D4)", async () => {
    const options = listRoute.options as unknown as RouteTestOptions & { pendingComponent?: unknown };
    for (const [search, statusGroup] of [[{ page: 2 }, "my_tasks"], [{ status_group: "all" }, undefined], [{ status_group: "in_transit" }, "in_transit"]] as const) {
      const queryClient = recordingQueryClient();
      const outcome = await loaderOutcome(() => options.loader?.({ context: { store: {}, queryClient }, deps: { search } } as never));
      expect(outcome).toBe("resolved");
      expect(queryClient.queries.map((entry) => entry.queryKey)).toEqual([warehouseTransferKeys.list({ ...search, status_group: statusGroup })]);
      expect(queryClient.queries[0]?.staleTime).toBe("static");
    }
    expect(options.pendingComponent).toBeUndefined();
    expect(options.errorComponent).toBeTypeOf("function");
  });

  it("uses local transfer load errors on all routes and preserves access and not-found errors", () => {
    const routes = [listRoute, newRoute, detailRoute, editRoute, prepareRoute, receiveRoute];
    for (const route of routes) expect((route.options as unknown as RouteTestOptions).errorComponent).toBeTypeOf("function");

    const errorComponent = (listRoute.options as unknown as RouteTestOptions).errorComponent;
    if (!errorComponent) throw new Error("Transfer route error component missing");
    const reset = vi.fn();
    const queryClient = new QueryClient();
    const renderError = (error: unknown) => render(createElement(QueryClientProvider, { client: queryClient }, createElement(errorComponent, { error, reset })));
    const { rerender } = renderError(new TypeError("Failed to fetch"));
    expect(screen.getByRole("alert").textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();

    rerender(createElement(QueryClientProvider, { client: queryClient }, createElement(errorComponent, { error: new ApiClientError(403, "Forbidden"), reset })));
    expect(screen.getByText("Akses Ditolak")).toBeDefined();
    rerender(createElement(QueryClientProvider, { client: queryClient }, createElement(errorComponent, { error: new ApiClientError(404, "Not found"), reset })));
    expect(screen.getByText("Gagal Memuat Halaman")).toBeDefined();
  });

  it("retries failed transfer data and invalidates the route when retry is clicked", async () => {
    routerMock.invalidate.mockClear();
    const queryFn = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ items: [{ document_number: "TRF-202611-00019" }] });
    const unrelatedQueryFn = vi.fn().mockRejectedValue(new TypeError("Unrelated query failed"));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(warehouseTransferKeys.detail("trf-cached"), { document_number: "TRF-CACHED" });
    const errorComponent = (listRoute.options as unknown as RouteTestOptions).errorComponent;
    if (!errorComponent) throw new Error("Transfer route error component missing");
    const reset = vi.fn();

    function QueryResult() {
      const query = useQuery({ queryKey: warehouseTransferKeys.list({ status_group: "my_tasks" }), queryFn });
      return query.data ? createElement("p", null, query.data.items[0]?.document_number) : null;
    }

    function UnrelatedQueryResult() {
      useQuery({ queryKey: ["unrelated", "failure"], queryFn: unrelatedQueryFn });
      return null;
    }

    render(
      createElement(QueryClientProvider, { client: queryClient },
        createElement(QueryResult),
        createElement(UnrelatedQueryResult),
        createElement(errorComponent, { error: new TypeError("Failed to fetch"), reset }),
      ),
    );
    await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryClient.getQueryState(warehouseTransferKeys.list({ status_group: "my_tasks" }))?.status).toBe("error"));
    await waitFor(() => expect(queryClient.getQueryState(["unrelated", "failure"])?.status).toBe("error"));

    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

    expect(await screen.findByText("TRF-202611-00019")).toBeDefined();
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(unrelatedQueryFn).toHaveBeenCalledOnce();
    expect(queryClient.getQueryState(["unrelated", "failure"])?.status).toBe("error");
    expect(routerMock.invalidate).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(warehouseTransferKeys.detail("trf-cached"))).toEqual({ document_number: "TRF-CACHED" });
  });
});
