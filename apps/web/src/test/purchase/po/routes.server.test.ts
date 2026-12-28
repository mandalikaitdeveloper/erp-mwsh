// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { firstReadablePurchaseOrderCategory } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { isRedirect } from "@tanstack/react-router";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import * as purchaseOrderService from "@/features/purchase/po/po.service";
import { Route as FragranceCandidatesRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as ImportCandidatesRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { Route as LocalCandidatesRoute } from "@/app/(application)/purchase/candidates/general-local/index";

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

    it.each([
        ["FRAGRANCE", FragranceCandidatesRoute],
        ["IMPORT", ImportCandidatesRoute],
        ["LOCAL", LocalCandidatesRoute],
    ] as const)("redirects the legacy %s candidate route to its Kebutuhan WO tab, without status or scope (AC2, bugfix 2026-12-02)", (category, route) => {
        try {
            route.options.beforeLoad?.({ search: { search: "wo-1", status: "DRAFT", scope: "all" } } as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({ options: { to: "/purchase/po", search: { search: "wo-1", category } } });
            // A kept status or scope would open another tab (purchaseOrderListTab reads scope first).
            const search = (error as { options: { search: Record<string, unknown> } }).options.search;
            expect(search.status).toBeUndefined();
            expect(search.scope).toBeUndefined();
        }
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
