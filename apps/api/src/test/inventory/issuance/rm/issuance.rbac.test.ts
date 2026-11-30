import { afterAll, beforeAll, describe, test, expect } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../../forecast/rm/forecast-setting.snapshot.js";

const BASE = "/api/app/inventory/issuance/rm";

let systemToken: string;
let readOnlyToken: string;
let writeToken: string;
let lockToken: string;
let exportToken: string;

const json = (token: string) => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
});

const makeToken = (perms: string[]) => encryptAccess({
    sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: "rbac@test.local",
});

// T06: the settings singleton outlives this file. The row saved in beforeAll is restored in afterAll.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    forecastSettingBefore = await snapshotForecastSetting();
    // RM Issuance accepts writes only while FG Forecast is inactive.
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
    systemToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: [], is_system: true, email: "sys@test.local",
    });
    readOnlyToken  = await makeToken(["inventory:rm-issuance:read"]);
    writeToken     = await makeToken(["inventory:rm-issuance:write"]);
    lockToken      = await makeToken(["inventory:rm-issuance:lock"]);
    exportToken    = await makeToken(["inventory:rm-issuance:export"]);
});

afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "rbac-rm-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rbac-rm-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RBAC-RM-" } } });
});

describe("RM Issuance RBAC matrix", () => {
    test("GET /: read-only → success", async () => {
        const res = await app.request(BASE, { headers: json(readOnlyToken) });
        expect(res.status).toBe(200);
    });

    test("GET /: no read → 403", async () => {
        const res = await app.request(BASE, { headers: json(writeToken) });
        expect(res.status).toBe(403);
    });

    test("PUT /: exact write → success", async () => {
        const suffix = crypto.randomUUID().slice(0, 8);
        const cat = await prisma.rawMatCategories.upsert({
            where: { slug: "rbac-rm-cat" }, update: {}, create: { slug: "rbac-rm-cat", name: "RBAC RM Cat" },
        });
        const rm = await prisma.rawMaterial.create({
            data: { slug: `rbac-rm-${suffix}`, barcode: `RBAC-RM-${suffix}`, name: `RBAC RM ${suffix}`, is_others: true,
                raw_mat_categories_id: cat.id, updated_by: "test" },
        });
        const ch = await prisma.issuanceChannel.create({
            data: { code: `RBAC-RM-CH-${suffix}`, name: `RBAC RM Ch ${suffix}`, created_by: "test", updated_by: "test" },
        });
        const res = await app.request(BASE, {
            method: "PUT", headers: json(writeToken),
            body: JSON.stringify({ rm_slug: rm.slug, year: 2026, month: 7, channels: [{ channel_code: ch.code, qty: 5 }] }),
        });
        expect(res.status).toBe(200);
    });

    test("PUT /: read-only → 403", async () => {
        const res = await app.request(BASE, {
            method: "PUT", headers: json(readOnlyToken),
            body: JSON.stringify({ rm_slug: "x", year: 2026, month: 7, channels: [{ channel_code: "x", qty: 1 }] }),
        });
        expect(res.status).toBe(403);
    });

    test("POST /lock: lock-only → success", async () => {
        const suffix = crypto.randomUUID().slice(0, 8);
        const cat = await prisma.rawMatCategories.upsert({
            where: { slug: "rbac-rm-cat" }, update: {}, create: { slug: "rbac-rm-cat", name: "RBAC RM Cat" },
        });
        const rm = await prisma.rawMaterial.create({
            data: { slug: `rbac-rm-lock-${suffix}`, barcode: `RBAC-RM-LOCK-${suffix}`, name: "RBAC RM Lock", is_others: true,
                raw_mat_categories_id: cat.id, updated_by: "test" },
        });
        const ch = await prisma.issuanceChannel.create({
            data: { code: `RBAC-RM-LOCK-${suffix}`, name: "RBAC RM Lock Ch", created_by: "test", updated_by: "test" },
        });
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, year: 2026, month: 7, qty: 5, created_by: "test" },
        });
        const res = await app.request(`${BASE}/lock`, {
            method: "POST", headers: json(lockToken),
            body: JSON.stringify({ rm_slug: rm.slug, year: 2026, month: 7, action: "lock" }),
        });
        expect(res.status).toBe(200);
    });

    test("POST /lock: read-only → 403", async () => {
        const res = await app.request(`${BASE}/lock`, {
            method: "POST", headers: json(readOnlyToken),
            body: JSON.stringify({ rm_slug: "x", year: 2026, month: 7, action: "lock" }),
        });
        expect(res.status).toBe(403);
    });

    test("GET /export: export-only → 200", async () => {
        const res = await app.request(`${BASE}/export`, { headers: json(exportToken) });
        expect(res.status).toBe(200);
    });

    test("GET /export: read-only → 403", async () => {
        const res = await app.request(`${BASE}/export`, { headers: json(readOnlyToken) });
        expect(res.status).toBe(403);
    });

    test("GET /rekap/export: export-only → 200", async () => {
        const res = await app.request(`${BASE}/rekap/export?year=2026&month=7`, { headers: json(exportToken) });
        expect(res.status).toBe(200);
    });

    test("system user bypasses all permissions", async () => {
        const res = await app.request(`${BASE}/rekap/export?year=2026&month=7`, {
            method: "GET", headers: json(systemToken),
        });
        expect(res.status).toBe(200);
    });

    test("DELETE / returns 404 tombstone", async () => {
        const res = await app.request(BASE, { method: "DELETE", headers: json(systemToken) });
        expect(res.status).toBe(404);
    });
});
