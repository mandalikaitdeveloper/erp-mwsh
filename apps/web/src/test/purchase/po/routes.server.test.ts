// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { firstReadablePurchaseOrderCategory } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import * as purchaseOrderService from "@/features/purchase/po/po.service";

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
}));

describe("purchase PO server-safe redirect helper", () => {
    it("selects readable categories by priority and supports fallback", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("LOCAL");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead], isSuperAdmin: false })).toBe("FRAGRANCE");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("IMPORT");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead], isSuperAdmin: false })).toBeNull();
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: true })).toBe("FRAGRANCE");
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: false })).toBeNull();
    });

    it("a Forecast key gives no readable category: the PO list has no Forecast-key bypass (BR1)", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve], isSuperAdmin: false })).toBeNull();
    });
});

describe("purchase PO detail route", () => {
    it("does not fetch PO detail while auth bootstrap has not populated the user", async () => {
        vi.mocked(purchaseOrderService.detail).mockClear();
        const context = { store: createStore(), queryClient: new QueryClient() };
        const detailLoader = PurchaseOrderDetailRoute.options.loader;
        if (typeof detailLoader !== "function") throw new Error("Expected Purchase Order detail loader function");
        expect(detailLoader({
            context,
            params: { slug: "po-local" },
        } as never)).toBeUndefined();
        expect(purchaseOrderService.detail).not.toHaveBeenCalled();
    });
});
