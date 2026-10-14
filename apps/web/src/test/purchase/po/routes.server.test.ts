// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { firstReadablePurchaseOrderCategory } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { isRedirect } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Route as PurchaseOrderEditRoute } from "@/app/(application)/purchase/po/$slug/edit";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import * as purchaseOrderService from "@/features/purchase/po/po.service";
import { Route as FragranceCandidatesRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as ImportCandidatesRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { Route as LocalCandidatesRoute } from "@/app/(application)/purchase/candidates/general-local/index";

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
}));

const editablePo = {
    slug: "po-local",
    category: "LOCAL",
} as ResponsePurchaseOrderDTO;

function makeAuthUser(permissions: string[]): AuthUser {
    return {
        id: "user-1",
        email: "staff@example.test",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Staff", last_name: null, photo: null },
    };
}

describe("purchase PO server-safe redirect helper", () => {
    it("selects readable categories by priority and supports fallback", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("LOCAL");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead], isSuperAdmin: false })).toBe("FRAGRANCE");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("IMPORT");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead], isSuperAdmin: false })).toBeNull();
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: true })).toBe("FRAGRANCE");
        expect(firstReadablePurchaseOrderCategory({ permissions: [], isSuperAdmin: false })).toBeNull();
    });

    it.each([
        [FragranceCandidatesRoute, "/purchase/draft/fragrance"],
        [ImportCandidatesRoute, "/purchase/draft/import"],
        [LocalCandidatesRoute, "/purchase/draft/local"],
    ])("preserves literal legacy candidate redirect", (route, target) => {
        try {
            route.options.beforeLoad?.({} as never);
            expect.fail("Expected redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            expect(error).toMatchObject({ options: { to: target } });
        }
    });
});

describe("purchase PO direct edit route", () => {
    it("loads only PO metadata, then denies editor access when a draft dependency is missing", async () => {
        vi.mocked(purchaseOrderService.detail).mockResolvedValue(editablePo);
        const store = createStore();
        store.set(currentUserAtom, makeAuthUser([
            PERMISSIONS.purchase.localRead,
            PERMISSIONS.supplier.read,
        ]));
        const context = { store, queryClient: new QueryClient() };

        const editLoader = PurchaseOrderEditRoute.options.loader;
        if (typeof editLoader !== "function") throw new Error("Expected Purchase Order edit loader function");
        await expect(editLoader({
            context,
            params: { slug: "po-local" },
        } as never)).rejects.toMatchObject({
            name: "ApiClientError",
            status: 403,
            message: `Permission required: ${PERMISSIONS.purchase.localWrite}, ${PERMISSIONS.warehouse.read}, ${PERMISSIONS.inventory.rmRead}, ${PERMISSIONS.master.chargeCategoryRead}`,
        });
        expect(purchaseOrderService.detail).toHaveBeenCalledTimes(1);
    });

    it("does not fetch PO metadata while auth bootstrap has not populated the user", async () => {
        vi.mocked(purchaseOrderService.detail).mockClear();
        const context = { store: createStore(), queryClient: new QueryClient() };
        const editLoader = PurchaseOrderEditRoute.options.loader;
        if (typeof editLoader !== "function") throw new Error("Expected Purchase Order edit loader function");
        await expect(editLoader({
            context,
            params: { slug: "po-local" },
        } as never)).resolves.toBeUndefined();
        expect(purchaseOrderService.detail).not.toHaveBeenCalled();
    });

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
