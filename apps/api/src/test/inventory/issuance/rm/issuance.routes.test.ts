import { afterAll, afterEach, beforeAll, beforeEach, describe, test, expect } from "bun:test";
import { latestClosedPeriod, shiftYearMonth } from "@erp/shared/lib/period-month";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../../../test/setup.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../../forecast/rm/forecast-setting.snapshot.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const BASE = "/api/app/inventory/issuance/rm";

const setFgForecastActive = (active: boolean) =>
    prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: active } });

async function createRm(slug: string, barcode: string, name: string, isOthers: boolean) {
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "rt-rm-iss-cat" },
        update: {},
        create: { slug: "rt-rm-iss-cat", name: "RT RM Iss Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "pcs" },
        update: {},
        create: { slug: "pcs", name: "PCS" },
    });
    return prisma.rawMaterial.create({
        data: { slug, barcode, name, is_others: isOthers, raw_mat_categories_id: cat.id, unit_id: unit.id, updated_by: "test" },
    });
}

async function upsertChannel(code: string) {
    return prisma.issuanceChannel.upsert({
        where: { code },
        update: { is_active: true },
        create: { code, name: code, created_by: "test", updated_by: "test" },
    });
}

let forecastSettingBefore: ForecastSettingSnapshot | undefined;
let superToken: string;
let noPermToken: string;
let readToken: string;
let writeToken: string;

async function cleanup() {
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "rt-rm-iss-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rt-rm-iss-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RT-RM-ISS-" } } });
}

async function createFixtures() {
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "rt-rm-iss-cat" },
        update: {},
        create: { slug: "rt-rm-iss-cat", name: "RT RM Iss Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "pcs" },
        update: {},
        create: { slug: "pcs", name: "PCS" },
    });
    const rm = await prisma.rawMaterial.create({
        data: {
            slug: "rt-rm-iss-01", barcode: "RT-RM-ISS-01",
            name: "RT RM Issuance", is_others: true,
            raw_mat_categories_id: cat.id, unit_id: unit.id,
            updated_by: "test",
        },
    });
    const ch = await prisma.issuanceChannel.create({
        data: { code: "RT-RM-ISS-CH", name: "RT RM Iss Ch", created_by: "test", updated_by: "test" },
    });
    return { rm, ch };
}

const json = (token: string) => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
});

const current = { year: 2026, month: 7 };
const body = (ch: { code: string }) => ({
    rm_slug: "rt-rm-iss-01", ...current, channels: [{ channel_code: ch.code, qty: 10 }],
});

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin",
        perms: ALL_PERMS, is_system: true, email: "super@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: [], is_system: false, email: "staff@test.local",
    });
    readToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm-issuance:read"], is_system: false, email: "staff@test.local",
    });
    writeToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff",
        perms: ["inventory:rm-issuance:write", "inventory:rm-issuance:read"], is_system: false, email: "staff@test.local",
    });
    // Default for this file: FG Forecast inactive, so RM Issuance accepts writes.
    forecastSettingBefore = await snapshotForecastSetting();
    await setFgForecastActive(false);
});

// T06: the settings singleton outlives this file. Restore the row saved in beforeAll.
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
    await cleanup();
});

describe("RM Issuance routes", () => {
    test("GET / requires auth", async () => {
        const res = await app.request(BASE, { method: "GET" });
        expect(res.status).toBe(401);
    });

    test("GET / with exact read permission → 200", async () => {
        const res = await app.request(BASE, { headers: json(readToken) });
        expect(res.status).toBe(200);
    });

    test("GET / with no perm → 403", async () => {
        const res = await app.request(BASE, { headers: json(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("PUT / with exact write permission → 200", async () => {
        const { rm, ch } = await createFixtures();
        const res = await app.request(BASE, {
            method: "PUT", headers: json(writeToken),
            body: JSON.stringify(body(ch)),
        });
        expect(res.status).toBe(200);
        await cleanup();
    });

    test("PUT / without write → 403", async () => {
        const res = await app.request(BASE, {
            method: "PUT", headers: json(readToken),
            body: JSON.stringify(body({ code: "X" })),
        });
        expect(res.status).toBe(403);
    });

    test("PUT / unknown RM → 404", async () => {
        const res = await app.request(BASE, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ rm_slug: "no-rm", ...current, channels: [{ channel_code: "X", qty: 1 }] }),
        });
        expect(res.status).toBe(404);
    });

    test("PUT / locked period → 409", async () => {
        const { rm, ch } = await createFixtures();
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, ...current, qty: 5, locked_at: new Date(), locked_by: "test", created_by: "test" },
        });
        await prisma.rMIssuance.updateMany({ where: { rm_id: rm.id }, data: { locked_at: new Date(), locked_by: "test" } });
        const res = await app.request(BASE, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify(body(ch)),
        });
        expect(res.status).toBe(409);
        await cleanup();
    });

    test("GET /rekap returns data → 200", async () => {
        const { rm, ch } = await createFixtures();
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, ...current, qty: 12.5, created_by: "test" },
        });
        const res = await app.request(`${BASE}/rekap?year=${current.year}&month=${current.month}`, {
            headers: json(superToken),
        });
        expect(res.status).toBe(200);
        await cleanup();
    });

    test("old FG path returns 404", async () => {
        const res = await app.request("/api/app/inventory/fg/issuance", { headers: json(superToken) });
        expect(res.status).toBe(404);
    });
});

describe("RM Issuance routes with the FG Forecast mode", () => {
    const closed = latestClosedPeriod();
    const openMonth = shiftYearMonth(closed, 1);

    beforeEach(cleanup);
    afterEach(async () => {
        await setFgForecastActive(false);
        await cleanup();
    });

    const save = (token: string, rmSlug: string, channelCode: string, qty: number, period = closed) =>
        app.request(BASE, {
            method: "PUT",
            headers: json(token),
            body: JSON.stringify({
                rm_slug: rmSlug, year: period.year, month: period.month,
                channels: [{ channel_code: channelCode, qty }],
            }),
        });

    test("save of a regular RM while inactive → 200, and the rekap shows it (AC3)", async () => {
        const rm = await createRm("rt-rm-iss-reg", "RT-RM-ISS-REG", "RT Regular", false);
        const ch = await upsertChannel("RT-RM-ISS-OFF");
        const res = await save(writeToken, rm.slug, ch.code, 300);
        expect(res.status).toBe(200);
        const rekap = await app.request(`${BASE}/rekap?year=${closed.year}&month=${closed.month}`, { headers: json(writeToken) });
        expect(rekap.status).toBe(200);
        const row = (await rekap.json()).data.items.find((item: { rm_slug: string }) => item.rm_slug === rm.slug);
        expect(row?.total_qty).toBe(300);
    });

    test("save of the open month → 400 PERIOD_NOT_CLOSED (AC5)", async () => {
        const rm = await createRm("rt-rm-iss-open", "RT-RM-ISS-OPEN", "RT Open", false);
        const ch = await upsertChannel("RT-RM-ISS-OFF");
        const res = await save(writeToken, rm.slug, ch.code, 5, openMonth);
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("PERIOD_NOT_CLOSED");
    });

    test("active: save and lock answer 409 RM_ISSUANCE_DISABLED and change no row (AC8, AB1)", async () => {
        const rm = await createRm("rt-rm-iss-act", "RT-RM-ISS-ACT", "RT Active", false);
        const ch = await upsertChannel("RT-RM-ISS-OFF");
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, year: closed.year, month: closed.month, qty: 5, created_by: "test" },
        });
        await setFgForecastActive(true);
        const saved = await save(writeToken, rm.slug, ch.code, 99);
        expect(saved.status).toBe(409);
        expect((await saved.json()).code).toBe("RM_ISSUANCE_DISABLED");
        const locked = await app.request(`${BASE}/lock`, {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, year: closed.year, month: closed.month, action: "lock" }),
        });
        expect(locked.status).toBe(409);
        expect((await locked.json()).code).toBe("RM_ISSUANCE_DISABLED");
        const row = await prisma.rMIssuance.findFirstOrThrow({ where: { rm_id: rm.id } });
        expect(Number(row.qty)).toBe(5);
        expect(row.locked_at).toBeNull();
    });

    test("active: an unknown RM slug answers 409 RM_ISSUANCE_DISABLED, not 404 (mode priority)", async () => {
        await setFgForecastActive(true);
        const res = await save(writeToken, "no-rm-slug", "RT-RM-ISS-OFF", 1);
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("RM_ISSUANCE_DISABLED");
    });

    test("active: the open month answers 409 RM_ISSUANCE_DISABLED, not 400 (mode priority)", async () => {
        const rm = await createRm("rt-rm-iss-pri", "RT-RM-ISS-PRI", "RT Priority", false);
        const ch = await upsertChannel("RT-RM-ISS-OFF");
        await setFgForecastActive(true);
        const res = await save(writeToken, rm.slug, ch.code, 1, openMonth);
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe("RM_ISSUANCE_DISABLED");
    });

    test("active: list answers 200 with every non-deleted RM (AC9)", async () => {
        await setFgForecastActive(true);
        await createRm("rt-rm-iss-reg2", "RT-RM-ISS-REG2", "RT Regular", false);
        await createRm("rt-rm-iss-oth", "RT-RM-ISS-OTH", "RT Others", true);
        const gone = await createRm("rt-rm-iss-del", "RT-RM-ISS-DEL", "RT Deleted", false);
        await prisma.rawMaterial.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
        const res = await app.request(`${BASE}?take=100`, { headers: json(readToken) });
        expect(res.status).toBe(200);
        const slugs = (await res.json()).data.items.map((item: { rm_slug: string }) => item.rm_slug);
        expect(slugs).toEqual(expect.arrayContaining(["rt-rm-iss-reg2", "rt-rm-iss-oth"]));
        expect(slugs).not.toContain("rt-rm-iss-del");
    });

    test("lock and unlock report the row count (AC26)", async () => {
        const rm = await createRm("rt-rm-iss-lk", "RT-RM-ISS-LK", "RT Lock", false);
        for (const code of ["RT-RM-ISS-ALL", "RT-RM-ISS-OFF"]) {
            const ch = await upsertChannel(code);
            await prisma.rMIssuance.create({
                data: { rm_id: rm.id, channel_id: ch.id, year: closed.year, month: closed.month, qty: 4, created_by: "test" },
            });
        }
        for (const action of ["lock", "unlock"]) {
            const res = await app.request(`${BASE}/lock`, {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ rm_slug: rm.slug, year: closed.year, month: closed.month, action }),
            });
            expect(res.status).toBe(200);
            expect((await res.json()).data.affected).toBe(2);
        }
    });

    test("read-only RM Issuance keys find an RM by a barcode fragment (AC29)", async () => {
        await createRm("rt-rm-iss-box", "PKG-BOX-50", "Kotak 50ml", false);
        const res = await app.request(`${BASE}?search=box-50`, { headers: json(readToken) });
        expect(res.status).toBe(200);
        const slugs = (await res.json()).data.items.map((item: { rm_slug: string }) => item.rm_slug);
        expect(slugs).toContain("rt-rm-iss-box");
    });

    test("active: rekap, report print, and report CSV answer 200 (AC32)", async () => {
        await setFgForecastActive(true);
        await createRm("rt-rm-iss-rep", "RT-RM-ISS-REP", "RT Report", false);
        const rekap = await app.request(`${BASE}/rekap?year=${closed.year}&month=${closed.month}`, { headers: json(readToken) });
        expect(rekap.status).toBe(200);
        const printed = await app.request(`${BASE}/report/print`, {
            method: "POST", headers: json(readToken), body: JSON.stringify({ scope: "ALL" }),
        });
        expect(printed.status).toBe(200);
        const csv = await app.request(`${BASE}/report/csv`, {
            method: "POST", headers: json(superToken), body: JSON.stringify({ scope: "ALL" }),
        });
        expect(csv.status).toBe(200);
    });
});
