// @vitest-environment node
import { describe, expect, it } from "vitest";
import { firstReadablePurchaseOrderCategory } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { isRedirect } from "@tanstack/react-router";
import { Route as FragranceCandidatesRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as ImportCandidatesRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { Route as LocalCandidatesRoute } from "@/app/(application)/purchase/candidates/general-local/index";

describe("purchase PO server-safe redirect helper", () => {
    it("selects readable categories by priority and supports fallback", () => {
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead], isSuperAdmin: false })).toBe("LOCAL");
        expect(firstReadablePurchaseOrderCategory({ permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead], isSuperAdmin: false })).toBe("FRAGRANCE");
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
