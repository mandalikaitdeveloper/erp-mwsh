import { describe, test, expect, beforeAll, beforeEach, afterEach } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import prisma from "../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let settingsToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const FG_PREFIX = "FC-RT-";
const CH_PREFIX = "FC_RT_";
const ACTOR = "forecast.routes@test.local";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: "staff@test.local" });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:run"], is_system: false, email: "staff@test.local" });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:adjust"], is_system: false, email: "staff@test.local" });
    finalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:finalize"], is_system: false, email: "staff@test.local" });
    settingsToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:settings"], is_system: false, email: "staff@test.local" });
});

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

beforeEach(cleanup);
afterEach(cleanup);

async function seedFgWithHistory(suffix: string) {
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(), name: `Forecast RT ${suffix}`, updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30 } });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}${suffix}`, name: `RT ${suffix}`, created_by: ACTOR } });
    for (let m = 1; m <= 12; m++) {
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR } });
    }
    return fg;
}

describe("GET /api/app/forecast", () => {
    test("401 without a token", async () => {
        const res = await app.request("/api/app/forecast");
        expect(res.status).toBe(401);
    });

    test("403 for a staff account without forecast:read (is_system: false)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 for an account holding forecast:read", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { status: string; data: { items: unknown[]; total: number; page: number; take: number } };
        expect(body.status).toBe("success");
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(body.data).toHaveProperty("total");
        expect(body.data).toHaveProperty("page");
        expect(body.data).toHaveProperty("take");
    });

    test("200 for a superadmin (is_system bypass)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });
});

describe("POST /api/app/forecast/run", () => {
    test("403 without forecast:run", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026 }),
        });
        expect(res.status).toBe(403);
    });

    test("422 on invalid horizon", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 13 }),
        });
        expect(res.status).toBe(422);
    });

    test("422 when required start_month is missing", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ start_year: 2026, horizon: 3 }),
        });
        expect(res.status).toBe(422);
    });

    test("201 runs the engine for a seeded FG", async () => {
        const fg = await seedFgWithHistory("RUN");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 2 }),
        });
        expect(res.status).toBe(201);
        const body = await res.json() as { data: { processed_fg_count: number; processed_record_count: number; skipped_fg_count: number; skipped_fgs: string[] } };
        expect(body.data.processed_fg_count).toBe(1);
        expect(body.data.processed_record_count).toBe(2);
        expect(body.data.skipped_fgs).toEqual([]);
    });

    test("400 when anchor month has no issuance", async () => {
        const fg = await seedFgWithHistory("RUN0");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 2, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(400);
    });
});

describe("GET /api/app/forecast/:fg_id", () => {
    test("200 returns the detail DTO for a run period", async () => {
        const fg = await seedFgWithHistory("DET");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request(`/api/app/forecast/${fg.id}?month=1&year=2026&horizon=1`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { fg_id: string; monthly_data: unknown[]; sales_history: unknown[] } };
        expect(body.data.fg_id).toBe(fg.id);
        expect(body.data.monthly_data).toHaveLength(1);
        expect(body.data.sales_history).toHaveLength(3);
    });

    test("404 when no forecast exists for the period", async () => {
        const fg = await seedFgWithHistory("DET0");
        const res = await app.request(`/api/app/forecast/${fg.id}?month=5&year=2026`, { headers: auth(readToken) });
        expect(res.status).toBe(404);
    });

    test("422 when month/year missing", async () => {
        const fg = await seedFgWithHistory("DET1");
        const res = await app.request(`/api/app/forecast/${fg.id}`, { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/manual-update", () => {
    test("403 without forecast:adjust", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(readToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2026, additional_ratio: 5 }),
        });
        expect(res.status).toBe(403);
    });

    test("422 when both final_forecast and additional_ratio supplied", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2026, final_forecast: 100, additional_ratio: 5 }),
        });
        expect(res.status).toBe(422);
    });

    test("200 stores additional_ratio for a run period", async () => {
        const fg = await seedFgWithHistory("MU");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }),
        });
        expect(res.status).toBe(200);
    });

    test("404 when no forecast exists for the period", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2000, additional_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });
});

describe("PATCH /api/app/forecast/safety-ratio", () => {
    test("200 stores add_ss_ratio for a run period", async () => {
        const fg = await seedFgWithHistory("SR");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: fg.id, month: 1, year: 2026, add_ss_ratio: 7 }),
        });
        expect(res.status).toBe(200);
    });

    test("422 when add_ss_ratio missing", async () => {
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/finalize", () => {
    test("200 finalizes a run period", async () => {
        const fg = await seedFgWithHistory("FIN");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { count: number } };
        expect(body.data.count).toBe(1);
    });

    test("200 finalize-on-empty is a no-op returning count 0", async () => {
        const res = await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 9, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { count: number } };
        expect(body.data.count).toBe(0);
    });

    test("403 without forecast:finalize", async () => {
        const res = await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(readToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        expect(res.status).toBe(403);
    });
});

describe("DELETE /api/app/forecast/period", () => {
    test("200 deletes the period rows", async () => {
        const fg = await seedFgWithHistory("DEL");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request("/api/app/forecast/period?month=1&year=2026", {
            method: "DELETE", headers: auth(finalizeToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { forecast: number; safety_stock: number } };
        expect(body.data.forecast).toBeGreaterThan(0);
    });

    test("403 without forecast:finalize", async () => {
        const res = await app.request("/api/app/forecast/period?month=1&year=2026", {
            method: "DELETE", headers: auth(readToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("DELETE /api/app/forecast/reset/:fg_id", () => {
    test("200 resets a single FG", async () => {
        const fg = await seedFgWithHistory("RST");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request(`/api/app/forecast/reset/${fg.id}`, {
            method: "DELETE", headers: auth(adjustToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { forecast: number; safety_stock: number } };
        expect(body.data.forecast).toBe(1);
    });

    test("403 without forecast:adjust", async () => {
        const res = await app.request(`/api/app/forecast/reset/${TEST_STAFF_ID}`, {
            method: "DELETE", headers: auth(readToken),
        });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/forecast/settings", () => {
    test("200 returns the settings singleton", async () => {
        const res = await app.request("/api/app/forecast/settings", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { use_lead_time: boolean } };
        expect(typeof body.data.use_lead_time).toBe("boolean");
    });

    test("403 without forecast:read", async () => {
        const res = await app.request("/api/app/forecast/settings", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

describe("PUT /api/app/forecast/settings", () => {
    test("200 updates use_lead_time", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(settingsToken),
            body: JSON.stringify({ use_lead_time: true }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: { use_lead_time: boolean } };
        expect(body.data.use_lead_time).toBe(true);
    });

    test("403 without forecast:settings even with forecast:adjust", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ use_lead_time: true }),
        });
        expect(res.status).toBe(403);
    });
});

afterEach(async () => {
    await prisma.forecastSetting.upsert({
        where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: { use_lead_time: false },
    });
});
