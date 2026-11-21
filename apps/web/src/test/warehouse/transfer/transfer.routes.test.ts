/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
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

type RouteTestOptions = {
  beforeLoad?: (input: never) => unknown;
  validateSearch?: (search: Record<string, unknown>) => unknown;
  loader?: (input: never) => Promise<unknown> | unknown;
  component?: unknown;
};

describe("warehouse transfer routes", () => {
  it("denies a user without a route permission and admits a permitted user", () => {
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [], profile: { first_name: "Staff", last_name: null, photo: null } });
    const context = { store };
    const listOptions = listRoute.options as unknown as RouteTestOptions;
    expect(() => listOptions.beforeLoad?.({ context } as never)).toThrow();
    store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferRead], profile: { first_name: "Staff", last_name: null, photo: null } });
    expect(() => listOptions.beforeLoad?.({ context } as never)).not.toThrow();

    const routes = [
      [listRoute, PERMISSIONS.warehouse.transferRead],
      [newRoute, PERMISSIONS.warehouse.transferWrite],
      [detailRoute, [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.transferWrite, PERMISSIONS.warehouse.transferPrepare, PERMISSIONS.warehouse.transferApproveSend, PERMISSIONS.warehouse.transferSend, PERMISSIONS.warehouse.transferReceive, PERMISSIONS.warehouse.transferApproveReceive, PERMISSIONS.warehouse.transferApproveLoss]],
      [editRoute, PERMISSIONS.warehouse.transferWrite],
      [prepareRoute, PERMISSIONS.warehouse.transferPrepare],
      [receiveRoute, PERMISSIONS.warehouse.transferReceive],
    ] as const;

    for (const [route, permission] of routes) {
      const options = route.options as unknown as RouteTestOptions;
      const permissions: string[] = Array.isArray(permission) ? [...permission] : [permission];
      store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions, profile: { first_name: "Staff", last_name: null, photo: null } });
      expect(() => options.beforeLoad?.({ context } as never)).not.toThrow();
    }
  });

  it("validates search and prefetches route data through QueryClient", async () => {
    const query = vi.fn().mockResolvedValue({});
    const context = { store: {}, queryClient: { query } };
    const listOptions = listRoute.options as unknown as RouteTestOptions;
    const parsed = listOptions.validateSearch?.({ status_group: "in_transit", page: 2 });
    expect(parsed).toMatchObject({ status_group: "in_transit", page: 2 });
    expect(() => listOptions.validateSearch?.({ status_group: "unknown" })).toThrow();

    const routes = [listRoute, newRoute, detailRoute, editRoute, prepareRoute, receiveRoute];
    expect((newRoute.options as unknown as RouteTestOptions).validateSearch).toBeTypeOf("function");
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
      if (route === listRoute) expect(queryKeys).toEqual([warehouseTransferKeys.list({})]);
      if (route === newRoute) expect(queryKeys).toEqual([warehouseTransferKeys.warehouses()]);
      if (route === detailRoute || route === prepareRoute || route === receiveRoute) expect(queryKeys).toEqual([warehouseTransferKeys.detail("trf-1")]);
      if (route === editRoute) expect(queryKeys).toEqual([warehouseTransferKeys.detail("trf-1"), warehouseTransferKeys.warehouses()]);
    }
  });
});
