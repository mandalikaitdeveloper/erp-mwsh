// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { Route as TrackingLayoutRoute } from "@/app/(application)/purchase/tracking/route";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import {
    canReadTracking,
    canWriteTracking,
    requireTrackingAccess,
} from "@/features/purchase/tracking/tracking-access";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";

const TRACKING_READ = PERMISSIONS.purchase.trackingRead;
const TRACKING_WRITE = PERMISSIONS.purchase.trackingWrite;
const PO_READ = PERMISSIONS.purchase.importRead;

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

function storeFor(permissions: string[]) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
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

describe("tracking read and write access (AC7, AC15, AC20)", () => {
    it("denies a PO reader alone", () => {
        expect(canReadTracking([PO_READ], false)).toBe(false);
    });

    it("denies a tracking reader without a PO category read", () => {
        expect(canReadTracking([TRACKING_READ], false)).toBe(false);
    });

    it("allows tracking read plus any PO category read", () => {
        for (const category of [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead]) {
            expect(canReadTracking([TRACKING_READ, category], false)).toBe(true);
        }
    });

    it("allows a super admin", () => {
        expect(canReadTracking([], true)).toBe(true);
        expect(canWriteTracking([], true)).toBe(true);
    });

    it("needs tracking write, tracking read and a category read to write", () => {
        expect(canWriteTracking([TRACKING_WRITE], false)).toBe(false);
        expect(canWriteTracking([TRACKING_WRITE, TRACKING_READ], false)).toBe(false);
        expect(canWriteTracking([TRACKING_WRITE, PO_READ], false)).toBe(false);
        expect(canWriteTracking([TRACKING_WRITE, TRACKING_READ, PO_READ], false)).toBe(true);
    });
});

describe("requireTrackingAccess route guard (AC7–AC8)", () => {
    it("throws 403 for a PO reader alone, a tracking reader alone and no grants", () => {
        expectDenied(() => requireTrackingAccess(storeFor([PO_READ])));
        expectDenied(() => requireTrackingAccess(storeFor([TRACKING_READ])));
        expectDenied(() => requireTrackingAccess(storeFor([])));
    });

    it("passes for tracking read plus a category read", () => {
        expect(requireTrackingAccess(storeFor([TRACKING_READ, PO_READ]))).toBe(true);
    });

    it("fails closed without a user", () => {
        expect(requireTrackingAccess(createStore())).toBe(false);
    });
});

describe("tracking layout route", () => {
    const run = (permissions: string[]) =>
        TrackingLayoutRoute.options.beforeLoad?.({ context: { store: storeFor(permissions) } } as never);

    it("guards every child URL with the tracking access rule", () => {
        expectDenied(() => run([PO_READ]));
        expectDenied(() => run([TRACKING_READ]));
        expect(run([TRACKING_READ, PO_READ])).toBe(true);
    });
});
