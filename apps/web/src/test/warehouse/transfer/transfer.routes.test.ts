import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/require-permission", () => ({ requirePermission: vi.fn() }));

import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Route as listRoute } from "@/app/(application)/warehouse/transfer/index";
import { Route as newRoute } from "@/app/(application)/warehouse/transfer/new";
import { Route as detailRoute } from "@/app/(application)/warehouse/transfer/$slug/index";
import { Route as editRoute } from "@/app/(application)/warehouse/transfer/$slug/edit";
import { Route as prepareRoute } from "@/app/(application)/warehouse/transfer/$slug/prepare";
import { Route as receiveRoute } from "@/app/(application)/warehouse/transfer/$slug/receive";

type RouteTestOptions = {
  beforeLoad?: (input: never) => unknown;
  validateSearch?: (search: Record<string, unknown>) => unknown;
  loader?: (input: never) => Promise<unknown> | unknown;
  component?: unknown;
};

describe("warehouse transfer routes", () => {
  it("guards every screen with its ui.md permission", () => {
    const guard = vi.mocked(requirePermission);
    const context = { store: {} };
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
      guard.mockClear();
      options.beforeLoad?.({ context } as never);
      expect(guard).toHaveBeenCalledWith(context.store, permission);
    }
  });

  it("validates search and prefetches route data through QueryClient", async () => {
    const query = vi.fn().mockResolvedValue({});
    const context = { store: {}, queryClient: { query } };
    const listOptions = listRoute.options as unknown as RouteTestOptions;
    const parsed = listOptions.validateSearch?.({ status_group: "in_transit", page: 2 });
    expect(parsed).toMatchObject({ status_group: "in_transit", page: 2 });

    const routes = [listRoute, newRoute, detailRoute, editRoute, prepareRoute, receiveRoute];
    for (const route of routes) {
      const options = route.options as unknown as RouteTestOptions;
      expect(options.validateSearch).toBeTypeOf("function");
      expect(options.validateSearch?.({})).toBeDefined();
      expect(options.loader).toBeTypeOf("function");
      expect(options.component).toBeTypeOf("function");
      query.mockClear();
      await options.loader?.({ context, deps: { search: {} }, params: { slug: "trf-1" } } as never);
      expect(query).toHaveBeenCalledOnce();
      expect(query.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ staleTime: "static" }));
    }
  });
});
