import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";

const PREFIX = "CC-ROUTE-";
const ALL_PERMS = getAllPermissions().map((permission) => permission.key);
let superToken = "";
let readOnlyToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const cleanup = () => prisma.purchaseChargeCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "cc-route-super@test.local" });
    readOnlyToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["master:charge_category:read"], is_system: false, email: "cc-route-staff@test.local" });
    await cleanup();
});
afterAll(cleanup);

describe("master charge-category routes", () => {
    test("list and detail need the read key (403 without it)", async () => {
        const noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "cc-route-none@test.local" });
        expect((await app.request("/api/app/master/charge-category", { headers: auth(noPermToken) })).status).toBe(403);
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        expect((await app.request(`/api/app/master/charge-category/${legacy.id}`, { headers: auth(noPermToken) })).status).toBe(403);
    });

    test("deactivating the legacy row over HTTP is allowed (200) and can be undone", async () => {
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        const off = await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ is_active: false }) });
        expect(off.status).toBe(200);
        expect(((await off.json()) as { data: { is_active: boolean } }).data.is_active).toBe(false);
        expect((await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ is_active: true }) })).status).toBe(200);
    });

    test("read permission lists, but create needs the create key", async () => {
        expect((await app.request("/api/app/master/charge-category", { headers: auth(readOnlyToken) })).status).toBe(200);
        const forbidden = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(readOnlyToken), body: JSON.stringify({ name: `${PREFIX}X`, treatment: "LANDED_COST", billed_by: "SUPPLIER" }) });
        expect(forbidden.status).toBe(403);
    });

    test("create, detail, update, delete round-trip with activity logs", async () => {
        const created = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Freight`, treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED" }) });
        expect(created.status).toBe(201);
        const { data } = (await created.json()) as { data: { id: number; slug: string } };
        expect(data.slug).toBe("cc-route-freight");
        expect((await app.request(`/api/app/master/charge-category/${data.id}`, { headers: auth(superToken) })).status).toBe(200);
        const updated = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ is_active: false }) });
        expect(updated.status).toBe(200);
        expect(((await updated.json()) as { data: { is_active: boolean } }).data.is_active).toBe(false);
        const badCombo = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ default_percent_value: 11 }) });
        expect(badCombo.status).toBe(422);
        expect((await app.request(`/api/app/master/charge-category/${data.id}`, { method: "DELETE", headers: auth(superToken) })).status).toBe(200);
        expect(await prisma.loggingActivity.count({ where: { email: "cc-route-super@test.local" } })).toBeGreaterThanOrEqual(3);
    });

    test("validation: percent default requires PERCENT type (422, master validator default); system row delete is 409", async () => {
        const invalid = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Bad`, treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "FIXED", default_percent_value: 11 }) });
        expect(invalid.status).toBe(422);
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        const res = await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "DELETE", headers: auth(superToken) });
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "CHARGE_CATEGORY_SYSTEM" });
    });

    test("PUT with only a name keeps an inactive category inactive (no is_active default injected)", async () => {
        const created = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Dormant`, treatment: "LANDED_COST", billed_by: "SUPPLIER", is_active: false }) });
        const { data } = (await created.json()) as { data: { id: number } };
        const renamed = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Dormant 2` }) });
        expect(renamed.status).toBe(200);
        expect(((await renamed.json()) as { data: { is_active: boolean } }).data.is_active).toBe(false);
    });

    test("AC9: DISCOUNT with THIRD_PARTY is 422 on POST and on a partial PUT checked on the merged row", async () => {
        const post = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Diskon Bea`, treatment: "DISCOUNT", billed_by: "THIRD_PARTY" }) });
        const created = await app.request("/api/app/master/charge-category", { method: "POST", headers: auth(superToken), body: JSON.stringify({ name: `${PREFIX}Bea Diskon`, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }) });
        const { data } = (await created.json()) as { data: { id: number } };

        const put = await app.request(`/api/app/master/charge-category/${data.id}`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ treatment: "DISCOUNT" }) });

        expect([post.status, created.status, put.status]).toEqual([422, 201, 422]);
        expect([((await post.json()) as { code: string }).code, ((await put.json()) as { code: string }).code]).toEqual(["VALIDATION_ERROR", "VALIDATION_ERROR"]);
        expect((await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { id: data.id } })).treatment).toBe("LANDED_COST");
    });

    test("AC9: 401 without a token and 403 without the update key on the DISCOUNT PUT", async () => {
        const legacy = await prisma.purchaseChargeCategory.findUniqueOrThrow({ where: { slug: "legacy-other" } });
        const body = JSON.stringify({ treatment: "DISCOUNT" });

        const noToken = await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
        const readOnly = await app.request(`/api/app/master/charge-category/${legacy.id}`, { method: "PUT", headers: auth(readOnlyToken), body });

        expect([noToken.status, readOnly.status]).toEqual([401, 403]);
    });
});
