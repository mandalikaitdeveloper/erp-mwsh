// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { canReadPayment, requirePaymentAccess } from "@/features/purchase/payment/payment-access";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";

const PAYMENT_READ = PERMISSIONS.purchase.paymentRead;
const CATEGORY_READS = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead];

function makeUser(permissions: string[], isSystem = false): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        is_system: isSystem,
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

function storeFor(permissions: string[], isSystem = false) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions, isSystem));
    return store;
}

function expectDenied(run: () => unknown): void {
    try {
        run();
        expect.fail("Expected a permission error");
    } catch (error) {
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 403 });
    }
}

describe("Purchase Payment page access (AC24, BR17)", () => {
    it("denies a PO category reader without the payment read key", () => {
        for (const category of CATEGORY_READS) expect(canReadPayment([category], false)).toBe(false);
    });

    it("denies a payment reader without any PO category read", () => {
        expect(canReadPayment([PAYMENT_READ], false)).toBe(false);
    });

    it("allows the payment read key plus any PO category read", () => {
        for (const category of CATEGORY_READS) expect(canReadPayment([PAYMENT_READ, category], false)).toBe(true);
    });

    it("allows a super admin", () => {
        expect(canReadPayment([], true)).toBe(true);
    });

    it("guard: throws ApiClientError(403) for a token with a category read and without the payment read key", () => {
        expectDenied(() => requirePaymentAccess(storeFor([PERMISSIONS.purchase.localRead])));
    });

    it("guard: throws ApiClientError(403) for the payment read key without a category read", () => {
        expectDenied(() => requirePaymentAccess(storeFor([PAYMENT_READ])));
    });

    it("guard: passes with the payment read key and a category read", () => {
        expect(requirePaymentAccess(storeFor([PAYMENT_READ, PERMISSIONS.purchase.importRead]))).toBe(true);
    });

    it("guard: passes for a system account", () => {
        expect(requirePaymentAccess(storeFor([], true))).toBe(true);
    });

    it("guard: returns false and does not throw while the session is not loaded", () => {
        expect(requirePaymentAccess(createStore())).toBe(false);
    });
});
