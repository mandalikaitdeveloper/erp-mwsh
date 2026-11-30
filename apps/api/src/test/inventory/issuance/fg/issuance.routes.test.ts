import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { GENDER } from "@prisma/client";
import { ResponseFGIssuanceSchema, ResponseFGIssuanceRekapSchema } from "../../../../modules/application/inventory/issuance/fg/issuance.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../test/setup.js";
import { restoreForecastSetting, snapshotForecastSetting } from "../../../forecast/rm/forecast-setting.snapshot.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let readToken: string;
let writeToken: string;
let channelId: number;
let fgSlug: string;
let fgId: string;
// The latest closed period: issuance accepts no later month.
const { year: testYear, month: testMonth } = latestClosedPeriod();

async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: "rt-iss-" } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: "rt-iss-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RT-ISS-CH-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: "rt-iss-cat" } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 7777 } });
}

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    readToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:fg-issuance:read"], is_system: false, email: "staff@test.local",
    });
    writeToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:fg-issuance:write"], is_system: false, email: "staff@test.local",
    });
    await cleanup();

    const ch = await prisma.issuanceChannel.create({
        data: { code: "RT-ISS-CH-01", name: "Test Channel", created_by: "test", updated_by: "test" },
    });
    channelId = ch.id;

    const size = await prisma.finishGoodSize.upsert({
        where: { size: 7777 },
        update: {},
        create: { size: 7777 },
    });
    const cat = await prisma.finishGoodCategory.upsert({
        where: { slug: "rt-iss-cat" },
        update: {},
        create: { slug: "rt-iss-cat", name: "RT Iss Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "pcs" },
        update: {},
        create: { slug: "pcs", name: "PCS" },
    });
    const fg = await prisma.finishGood.create({
        data: {
            code: "RT-ISS-FG-01", name: "RT Issuance FG", slug: "rt-iss-fg-01",
            size: { connect: { id: size.id } },
            category: { connect: { id: cat.id } },
            unit: { connect: { id: unit.id } },
            gender: GENDER.MEN,
            updated_by: "test",
        },
    });
    fgId = fg.id;
    fgSlug = fg.slug;
});
afterAll(cleanup);

const BASE = "/api/app/inventory/issuance/fg";
const auth = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

describe("FG Issuance routes", () => {
    test("old API route is removed without alias", async () => {
        const res = await app.request("/api/app/inventory/fg/issuance", { headers: auth(superToken) });
        expect(res.status).toBe(404);
    });

    test("GET / without auth → 401", async () => {
        const res = await app.request(BASE);
        expect(res.status).toBe(401);
    });

    test("GET /rekap without auth → 401", async () => {
        const res = await app.request(`${BASE}/rekap?year=${testYear}&month=${testMonth}`);
        expect(res.status).toBe(401);
    });

    test("PUT / without auth → 401", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 100 }],
            }),
        });
        expect(res.status).toBe(401);
    });

    test("GET / without perm → 403", async () => {
        const res = await app.request(BASE, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("GET /rekap without perm → 403", async () => {
        const res = await app.request(`${BASE}/rekap?year=${testYear}&month=${testMonth}`, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("PUT / without write perm → 403", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(noPermToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 100 }],
            }),
        });
        expect(res.status).toBe(403);
    });

    test("GET / rejects write-only permission → 403", async () => {
        const res = await app.request(BASE, { headers: auth(writeToken) });
        expect(res.status).toBe(403);
    });

    test("PUT / rejects read-only permission → 403", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(readToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 100 }],
            }),
        });
        expect(res.status).toBe(403);
    });

    test("GET / with exact read permission → 200", async () => {
        const res = await app.request(BASE, { headers: auth(readToken) });
        expect(res.status).toBe(200);
    });

    test("GET /rekap with exact read permission → 200", async () => {
        const res = await app.request(`${BASE}/rekap?year=${testYear}&month=${testMonth}`, {
            headers: auth(readToken),
        });
        expect(res.status).toBe(200);
    });

    test("PUT / with exact write permission → 200", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(writeToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 75 }],
            }),
        });
        expect(res.status).toBe(200);
    });

    test("PUT / creates bulk upsert → 200 and valid Response shape", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 100 }],
            }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.updated).toBe(1);
        expect(body.data.items).toBeDefined();
        expect(body.data.items.length).toBe(1);
        expect(ResponseFGIssuanceSchema.safeParse(body.data.items[0]).success).toBe(true);
    });

    test("PUT / updates existing → 200", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 150 }],
            }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.updated).toBe(1);
    });

    test("PUT / invalid channel → 400", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "DOES_NOT_EXIST", qty: 50 }],
            }),
        });
        expect(res.status).toBe(400);
    });

    test("PUT / unknown FG → 404", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: "rt-iss-unknown",
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 50 }],
            }),
        });
        expect(res.status).toBe(404);
    });

    test("GET /rekap returns data → 200 with valid RekapItem shape", async () => {
        const res = await app.request(`${BASE}/rekap?year=${testYear}&month=${testMonth}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items.length).toBeGreaterThanOrEqual(1);
        const rekapItem = body.data.items[0];
        expect(ResponseFGIssuanceRekapSchema.safeParse(rekapItem).success).toBe(true);
        expect(rekapItem.total_qty).toBeGreaterThan(0);
        expect(body.data.year).toBe(testYear);
        expect(body.data.month).toBe(testMonth);
    });

    test("GET /rekap empty period → 200 with empty items", async () => {
        const res = await app.request(`${BASE}/rekap?year=2020&month=1&fg_slug=${fgSlug}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items.length).toBe(0);
    });

    test("GET / lists issuance → 200 with valid ResponseFGIssuance shape", async () => {
        // Response validation must target this fixture, even on a crowded page.
        for (let index = 0; index < 11; index += 1) {
            const other = await prisma.finishGood.create({
                data: {
                    code: `RT-ISS-OTHER-${index}`, slug: `rt-iss-other-${index}`,
                    name: `RT Issuance Other ${index}`, updated_by: "test",
                },
            });
            await prisma.fGIssuance.create({
                data: {
                    fg_id: other.id, channel_id: channelId, year: testYear, month: testMonth,
                    qty: 200, created_by: "test", updated_by: "test",
                },
            });
        }
        const res = await app.request(`${BASE}?fg_slug=${fgSlug}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items.length).toBeGreaterThanOrEqual(1);
        const item = body.data.items.find((candidate: { fg_slug: string }) => candidate.fg_slug === fgSlug);
        expect(item).toBeDefined();
        expect(ResponseFGIssuanceSchema.safeParse(item).success).toBe(true);
    });

    test("GET / list with date filter → 200", async () => {
        const res = await app.request(`${BASE}?start_year=${testYear}&start_month=${testMonth}`, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.items.length).toBeGreaterThanOrEqual(1);
    });

    test("PUT / locked period → 409", async () => {
        await prisma.fGIssuance.updateMany({
            where: { fg_id: fgId, year: testYear, month: testMonth },
            data: { locked_at: new Date(), locked_by: "test" },
        });
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: 200 }],
            }),
        });
        expect(res.status).toBe(409);
        // Unlock for cleanup
        await prisma.fGIssuance.updateMany({
            where: { fg_id: fgId, year: testYear, month: testMonth },
            data: { locked_at: null, locked_by: null },
        });
    });

    test("PUT / rejects negative quantity → 400", async () => {
        const res = await app.request(BASE, {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({
                fg_slug: fgSlug,
                year: testYear,
                month: testMonth,
                channels: [{ channel_code: "RT-ISS-CH-01", qty: -1 }],
            }),
        });
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(Array.isArray(body.details)).toBe(true);
    });

    test("PUT / saves an FG with is_others = true in either mode (AC16)", async () => {
        await prisma.finishGood.update({ where: { id: fgId }, data: { is_others: true } });
        const settingBefore = await snapshotForecastSetting();
        try {
            for (const active of [false, true]) {
                await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: active } });
                const res = await app.request(BASE, {
                    method: "PUT",
                    headers: auth(superToken),
                    body: JSON.stringify({
                        fg_slug: fgSlug,
                        year: testYear,
                        month: testMonth,
                        channels: [{ channel_code: "RT-ISS-CH-01", qty: active ? 11 : 10 }],
                    }),
                });
                expect(res.status).toBe(200);
            }
        } finally {
            await prisma.finishGood.update({ where: { id: fgId }, data: { is_others: false } });
            await restoreForecastSetting(settingBefore);
        }
    });
});
