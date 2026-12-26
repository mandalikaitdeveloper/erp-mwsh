import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import type { SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setRecommendationStage } from "../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { PERIOD, createItemRm, createWorkOrder } from "../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

// The six supplier writer routes that move a planning group (recommendation approval T26: AC40e, S01, T09): 401 without a
// token, 403 without the permission (the Fragrance routes use their own keys, not the main keys), and the 409 mapping.
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };

const tokens: Record<string, string> = {};
const mint = (sub: string, perms: string[], email: string, is_system = false) =>
    encryptAccess({ sub, role: "staff", perms, is_system, email });

beforeAll(async () => {
    tokens.super = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: "supplier.routes.super@test.local" });
    tokens.none = await mint(TEST_STAFF_ID, [], "supplier.routes.none@test.local");
    tokens.mainOnly = await mint(TEST_STAFF_ID, ["supplier:update", "supplier:delete", "supplier:restore"], "supplier.routes.main@test.local");
    tokens.fragranceOnly = await mint(TEST_STAFF_ID, ["supplier:fragrance:update", "supplier:fragrance:delete", "supplier:fragrance:restore"], "supplier.routes.fragrance@test.local");
});
beforeEach(async () => {
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    await cleanupRecommendationFlow();
});
afterAll(async () => {
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    await cleanupRecommendationFlow();
});

let counter = 0;
async function seedSupplier(kind: "FP_LOCAL" | "FFO") {
    counter += 1;
    const rm = await createItemRm(`SR${counter}`, kind);
    await createWorkOrder(rm.id, 10);
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { id: true, slug: true } } } });
    return link.supplier;
}

const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(path, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

const ROUTES = [
    { label: "PUT /suppliers/:slug", method: "PUT", path: (slug: string) => `/api/app/suppliers/${slug}`, body: { name: "Route Rename" }, fragrance: false, key: "mainOnly" },
    { label: "DELETE /suppliers/:slug", method: "DELETE", path: (slug: string) => `/api/app/suppliers/${slug}`, body: undefined, fragrance: false, key: "mainOnly" },
    { label: "POST /suppliers/:slug/restore", method: "POST", path: (slug: string) => `/api/app/suppliers/${slug}/restore`, body: undefined, fragrance: false, key: "mainOnly" },
    { label: "PUT /suppliers/fragrance/:slug", method: "PUT", path: (slug: string) => `/api/app/suppliers/fragrance/${slug}`, body: { name: "Route Rename" }, fragrance: true, key: "fragranceOnly" },
    { label: "DELETE /suppliers/fragrance/:slug", method: "DELETE", path: (slug: string) => `/api/app/suppliers/fragrance/${slug}`, body: undefined, fragrance: true, key: "fragranceOnly" },
    { label: "POST /suppliers/fragrance/:slug/restore", method: "POST", path: (slug: string) => `/api/app/suppliers/fragrance/${slug}/restore`, body: undefined, fragrance: true, key: "fragranceOnly" },
] as const;

describe("401 and 403 of the six routes", () => {
    for (const route of ROUTES) {
        test(`${route.label}: 401 without a token`, async () => {
            expect((await call(route.method, route.path("x-none"), null, route.body)).status).toBe(401);
        });

        test(`${route.label}: 403 for a token without any supplier permission`, async () => {
            expect((await call(route.method, route.path("x-none"), tokens.none!, route.body)).status).toBe(403);
        });

        test(`${route.label}: 403 for a token that holds only the keys of the other route family`, async () => {
            const wrong = route.fragrance ? tokens.mainOnly! : tokens.fragranceOnly!;
            expect((await call(route.method, route.path("x-none"), wrong, route.body)).status).toBe(403);
        });
    }
});

describe("AC40e through the routes: the 409 mapping", () => {
    test("PUT /suppliers/:slug with a source change that moves a WO out of a WAITING_APPROVAL unit: 409 RECOMMENDATION_LOCKED, the supplier stays", async () => {
        const supplier = await seedSupplier("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        const res = await call("PUT", `/api/app/suppliers/${supplier.slug}`, tokens.super!, { source: "IMPORT" });

        expect(res.status).toBe(409);
        expect(((await res.json()) as { code?: string }).code).toBe("RECOMMENDATION_LOCKED");
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).source).toBe("LOCAL");
    });

    test("DELETE /suppliers/:slug with a WAITING_APPROVAL unit: 409 RECOMMENDATION_LOCKED, the supplier stays live", async () => {
        const supplier = await seedSupplier("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        const res = await call("DELETE", `/api/app/suppliers/${supplier.slug}`, tokens.super!);

        expect(res.status).toBe(409);
        expect(((await res.json()) as { code?: string }).code).toBe("RECOMMENDATION_LOCKED");
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).deleted_at).toBeNull();
    });

    test("DELETE /suppliers/fragrance/:slug with a DRAFT unit works with the Fragrance delete key only", async () => {
        const supplier = await seedSupplier("FFO");

        const res = await call("DELETE", `/api/app/suppliers/fragrance/${supplier.slug}`, tokens.fragranceOnly!);

        expect(res.status).toBe(200);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).deleted_at).not.toBeNull();
    });
});
