import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import {
    firstReadablePurchaseOrderCategory,
    purchaseOrderCapabilityAuth,
    resolvePurchaseOrderCapability,
} from "@/features/purchase/po/po-capability-guard";

describe("purchase order capability resolution", () => {
    it("reads the current capability snapshot from the session store", () => {
        const store = createStore();
        expect(purchaseOrderCapabilityAuth(store)).toBeNull();
        store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [PERMISSIONS.purchase.localRead], profile: { first_name: "A", last_name: null, photo: null } });
        expect(purchaseOrderCapabilityAuth(store)).toEqual({ permissions: [PERMISSIONS.purchase.localRead], isSuperAdmin: false });
    });
    it("stays pending until the authenticated user is available", () => {
        expect(resolvePurchaseOrderCapability("LOCAL", "read", null)).toEqual({ status: "pending" });
    });

    it("allows read with only the PO category permission — supplier master is not a page prerequisite", () => {
        expect(resolvePurchaseOrderCapability("LOCAL", "read", {
            permissions: [PERMISSIONS.purchase.localRead],
            isSuperAdmin: false,
        })).toEqual({ status: "allowed", missing: [] });
    });

    it("requires every draft dependency", () => {
        expect(resolvePurchaseOrderCapability("IMPORT", "draft", {
            permissions: [PERMISSIONS.purchase.importRead, PERMISSIONS.supplier.read, PERMISSIONS.warehouse.read],
            isSuperAdmin: false,
        })).toEqual({
            status: "denied",
            missing: [PERMISSIONS.purchase.importWrite, PERMISSIONS.inventory.rmRead, PERMISSIONS.master.chargeCategoryRead],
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

    it("chooses the first readable category in FRAGRANCE, IMPORT, LOCAL order", () => {
        expect(firstReadablePurchaseOrderCategory({
            permissions: [
                PERMISSIONS.purchase.importRead,
                PERMISSIONS.purchase.localRead,
            ],
            isSuperAdmin: false,
        })).toBe("IMPORT");
    });
});
