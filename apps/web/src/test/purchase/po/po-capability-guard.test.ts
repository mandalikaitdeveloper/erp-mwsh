import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import {
    firstReadablePurchaseOrderCategory,
    resolvePurchaseOrderCapability,
} from "@/features/purchase/po/po-capability-guard";

describe("purchase order capability resolution", () => {
    it("stays pending until the authenticated user is available", () => {
        expect(resolvePurchaseOrderCapability("LOCAL", "read", null)).toEqual({ status: "pending" });
    });

    it("denies read when the PO category permission exists but the matching supplier master permission is missing", () => {
        expect(resolvePurchaseOrderCapability("LOCAL", "read", {
            permissions: [PERMISSIONS.purchase.localRead],
            isSuperAdmin: false,
        })).toEqual({
            status: "denied",
            missing: [PERMISSIONS.supplier.read],
        });
    });

    it("requires every draft dependency", () => {
        expect(resolvePurchaseOrderCapability("IMPORT", "draft", {
            permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read, PERMISSIONS.warehouse.read],
            isSuperAdmin: false,
        })).toEqual({
            status: "denied",
            missing: [PERMISSIONS.purchase.importWrite, PERMISSIONS.inventory.rmRead],
        });
    });

    it("allows system bypass and does not cross category boundaries", () => {
        expect(resolvePurchaseOrderCapability("FRAGRANCE", "draft", {
            permissions: [],
            isSuperAdmin: true,
        })).toEqual({ status: "allowed", missing: [] });
        expect(resolvePurchaseOrderCapability("LOCAL", "read", {
            permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read],
            isSuperAdmin: false,
        })).toEqual({
            status: "denied",
            missing: [PERMISSIONS.purchase.localRead],
        });
    });

    it("chooses the first category with a complete read bundle", () => {
        expect(firstReadablePurchaseOrderCategory({
            permissions: [
                PERMISSIONS.purchase.fragranceRead,
                PERMISSIONS.purchase.importRead,
                PERMISSIONS.supplier.read,
                PERMISSIONS.purchase.localRead,
            ],
            isSuperAdmin: false,
        })).toBe("IMPORT");
    });
});
