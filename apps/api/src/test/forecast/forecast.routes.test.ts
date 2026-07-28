import { describe, test, expect, beforeAll, beforeEach, afterEach } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import prisma from "../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";
import type { LogActivities } from "@prisma/client";
import {
    ResponseForecastSchema,
    ResponseForecastRunSchema,
    ResponseForecastMutationSchema,
    ResponseForecastCountSchema,
    ResponseForecastResetSchema,
    ResponseForecastSettingSchema,
} from "@erp/shared/forecast/forecast.schema";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let settingsToken: string;

const ROUTE_ACTOR_EMAIL = "forecast-route@test.local";
const FG_PREFIX = "FC-ROUTE-";
const CH_PREFIX = "FC_ROUTE_";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const endpointAuthCases = [
    { name: "run", path: "/api/app/forecast/run", method: "POST" as const, body: { start_month: 1, start_year: 2026 }, deniedToken: () => readToken },
    { name: "list", path: "/api/app/forecast", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "detail", path: "/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026", method: "GET" as const, deniedToken: () => runToken },
    { name: "manual update", path: "/api/app/forecast/manual-update", method: "PATCH" as const, body: { fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, additional_ratio: 5 }, deniedToken: () => readToken },
    { name: "safety ratio", path: "/api/app/forecast/safety-ratio", method: "PATCH" as const, body: { fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, add_ss_ratio: 5 }, deniedToken: () => readToken },
    { name: "finalize", path: "/api/app/forecast/finalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "delete period", path: "/api/app/forecast/period?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "reset FG", path: "/api/app/forecast/reset/11111111-1111-4111-8111-111111111111?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "bulk reset", path: "/api/app/forecast/bulk-reset", method: "PATCH" as const, body: { fg_ids: ["11111111-1111-4111-8111-111111111111"], month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "get settings", path: "/api/app/forecast/settings", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "update settings", path: "/api/app/forecast/settings", method: "PUT" as const, body: { use_lead_time: true }, deniedToken: () => adjustToken },
] as const;

async function cleanupRouteFixtures() {
    await prisma.loggingActivity.deleteMany({ where: { email: ROUTE_ACTOR_EMAIL } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

async function restoreRouteForecastSetting() {
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, use_lead_time: false, updated_by: null },
        update: { use_lead_time: false, updated_by: null },
    });
}

beforeEach(async () => {
    await cleanupRouteFixtures();
    await restoreRouteForecastSetting();
});

afterEach(async () => {
    await cleanupRouteFixtures();
    await restoreRouteForecastSetting();
});

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ROUTE_ACTOR_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:run"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:adjust"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    finalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:finalize"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    settingsToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:settings"], is_system: false, email: ROUTE_ACTOR_EMAIL });
});

async function seedFgWithHistory(suffix: string) {
    const fg = await prisma.finishGood.create({
        data: { code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(), name: `Forecast RT ${suffix}`, updated_by: ROUTE_ACTOR_EMAIL },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30 } });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}${suffix}`, name: `RT ${suffix}`, created_by: ROUTE_ACTOR_EMAIL } });
    for (let m = 1; m <= 12; m++) {
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ROUTE_ACTOR_EMAIL } });
    }
    return fg;
}

async function assertActivity(activity: LogActivities, descriptionIncludes: string) {
    const rows = await prisma.loggingActivity.findMany({
        where: { email: ROUTE_ACTOR_EMAIL, activity },
        orderBy: { id: "desc" },
        take: 1,
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.description).toContain(descriptionIncludes);
}

describe("forecast route authentication and authorization matrix", () => {
    for (const endpoint of endpointAuthCases) {
        test(`${endpoint.name}: 401 without a token`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? { "content-type": "application/json" } : undefined,
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(401);
        });

        test(`${endpoint.name}: 403 without its exact permission`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? json(endpoint.deniedToken()) : auth(endpoint.deniedToken()),
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(403);
        });
    }

    test("system position bypasses permission checks with an empty permission list", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });
});

describe("GET /api/app/forecast", () => {
    test("200 for an account holding forecast:read parses canonical list envelope", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastSchema.array().safeParse((body as { data: { items: unknown } }).data.items);
        expect(parsed.success).toBe(true);
        const data = (body as { data: { items: unknown[]; total: number; page: number; take: number; query: unknown } }).data;
        expect(data).toHaveProperty("total");
        expect(data).toHaveProperty("page");
        expect(data).toHaveProperty("take");
        expect(data).toHaveProperty("query");
        expect(Array.isArray(data.items)).toBe(true);
    });

    test("422 on invalid query (negative page)", async () => {
        const res = await app.request("/api/app/forecast?page=0", { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });
});

describe("POST /api/app/forecast/run", () => {
    test("201 runs the engine for a seeded FG and logs CREATE", async () => {
        const fg = await seedFgWithHistory("RUN");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 2 }),
        });
        expect(res.status).toBe(201);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastRunSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.processed_fg_count).toBe(1);
        expect(parsed.data!.processed_record_count).toBe(2);
        expect(parsed.data!.skipped_fgs).toEqual([]);
        await assertActivity("CREATE", "Forecast Run:");
        const stored = await prisma.forecast.findMany({ where: { fg_id: fg.id } });
        expect(stored.length).toBe(2);
    });

    test("400 when anchor month has no issuance", async () => {
        const fg = await seedFgWithHistory("RUN0");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 2, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(400);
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

    test("404 when target FG does not exist", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: "11111111-1111-4111-8111-111111111111", start_month: 1, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(404);
    });
});

describe("GET /api/app/forecast/:fg_id", () => {
    test("200 returns the detail DTO for a run period with horizon-controlled monthly_data", async () => {
        const fg = await seedFgWithHistory("DET");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 3 }),
        });
        const res = await app.request(`/api/app/forecast/${fg.id}?month=1&year=2026&horizon=3`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.monthly_data).toHaveLength(3);
        expect(parsed.data!.sales_history).toHaveLength(3);
        expect(parsed.data!.fg_id).toBe(fg.id);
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

    test("422 when fg_id is not a uuid", async () => {
        const res = await app.request("/api/app/forecast/not-a-uuid?month=1&year=2026", { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });

    test("422 when horizon exceeds the allowed maximum", async () => {
        const res = await app.request("/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026&horizon=13", { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/manual-update", () => {
    test("200 stores additional_ratio and logs UPDATE", async () => {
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
        const body = await res.json() as unknown;
        expect(ResponseForecastMutationSchema.safeParse((body as { data: unknown }).data).success).toBe(true);
        const stored = await prisma.forecast.findFirst({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(stored).not.toBeNull();
        expect(Number(stored!.additional_ratio)).toBe(10);
        expect(stored!.status).toBe("ADJUSTED");
        expect(stored!.updated_by).toBe(ROUTE_ACTOR_EMAIL);
        await assertActivity("UPDATE", "Forecast Manual Update:");
    });

    test("404 when no forecast exists for the period", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2000, additional_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });

    test("422 when both final_forecast and additional_ratio supplied", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2026, final_forecast: 100, additional_ratio: 5 }),
        });
        expect(res.status).toBe(422);
    });

    test("422 when neither final_forecast nor additional_ratio is supplied", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });

    test("409 when period is already FINALIZED", async () => {
        const fg = await seedFgWithHistory("MUF");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }),
        });
        expect(res.status).toBe(409);
    });
});

describe("PATCH /api/app/forecast/safety-ratio", () => {
    test("200 stores add_ss_ratio and logs UPDATE", async () => {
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
        const body = await res.json() as unknown;
        expect(ResponseForecastMutationSchema.safeParse((body as { data: unknown }).data).success).toBe(true);
        const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(ss).not.toBeNull();
        expect(Number(ss!.additional_ratio)).toBe(7);
        await assertActivity("UPDATE", "Forecast %SAFETY:");
    });

    test("422 when add_ss_ratio missing", async () => {
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });

    test("404 when no forecast exists for the period", async () => {
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "a0000000-0000-4000-8000-000000000000", month: 1, year: 2000, add_ss_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });

    test("409 when period is already FINALIZED", async () => {
        const fg = await seedFgWithHistory("SRF");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: fg.id, month: 1, year: 2026, add_ss_ratio: 7 }),
        });
        expect(res.status).toBe(409);
    });
});

describe("PATCH /api/app/forecast/finalize", () => {
    test("200 finalizes a run period and logs UPDATE", async () => {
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
        const body = await res.json() as unknown;
        const parsed = ResponseForecastCountSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.count).toBe(1);
        const stored = await prisma.forecast.findFirst({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(stored!.status).toBe("FINALIZED");
        await assertActivity("UPDATE", "Forecast Finalize:");
    });

    test("200 finalize-on-empty is a no-op returning count 0", async () => {
        const res = await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 9, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        expect(ResponseForecastCountSchema.safeParse((body as { data: unknown }).data).success).toBe(true);
        expect((body as { data: { count: number } }).data.count).toBe(0);
    });

    test("422 when month missing", async () => {
        const res = await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ year: 2026 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("DELETE /api/app/forecast/period", () => {
    test("200 deletes the period rows and logs DELETE", async () => {
        const fg = await seedFgWithHistory("DEL");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request("/api/app/forecast/period?month=1&year=2026", {
            method: "DELETE", headers: auth(finalizeToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastResetSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.forecast).toBe(1);
        expect(parsed.data!.safety_stock).toBe(1);
        const remaining = await prisma.forecast.findMany({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(remaining.length).toBe(0);
        const ssRemaining = await prisma.fGSafetyStock.findMany({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(ssRemaining.length).toBe(0);
        await assertActivity("DELETE", "Forecast Delete Period:");
    });

    test("422 when month missing", async () => {
        const res = await app.request("/api/app/forecast/period?year=2026", {
            method: "DELETE", headers: auth(finalizeToken),
        });
        expect(res.status).toBe(422);
    });
});

describe("DELETE /api/app/forecast/reset/:fg_id", () => {
    test("200 resets a single FG for the active period and logs DELETE", async () => {
        const fg = await seedFgWithHistory("RST");
        await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
        });
        const res = await app.request(`/api/app/forecast/reset/${fg.id}?month=1&year=2026`, {
            method: "DELETE", headers: auth(adjustToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastResetSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.forecast).toBe(1);
        expect(parsed.data!.safety_stock).toBe(1);
        expect(parsed.data!.skipped_count).toBe(0);
        const remaining = await prisma.forecast.findMany({ where: { fg_id: fg.id } });
        expect(remaining.length).toBe(0);
        await assertActivity("DELETE", "Forecast Reset FG:");
    });

    test("422 when fg_id is not a uuid", async () => {
        const res = await app.request(`/api/app/forecast/reset/${TEST_STAFF_ID}?month=1&year=2026`, {
            method: "DELETE", headers: auth(adjustToken),
        });
        expect(res.status).toBe(422);
    });

    test("422 when month/year query missing", async () => {
        const fg = await seedFgWithHistory("RST-NOQ");
        const res = await app.request(`/api/app/forecast/reset/${fg.id}`, {
            method: "DELETE", headers: auth(adjustToken),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/bulk-reset", () => {
    test("200 resets multiple FGs for the active period and logs DELETE", async () => {
        const fg1 = await seedFgWithHistory("BULK1");
        const fg2 = await seedFgWithHistory("BULK2");
        for (const fg of [fg1, fg2]) {
            await app.request("/api/app/forecast/run", {
                method: "POST", headers: json(runToken),
                body: JSON.stringify({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 1 }),
            });
        }
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_ids: [fg1.id, fg2.id], month: 1, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastResetSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.forecast).toBe(2);
        expect(parsed.data!.safety_stock).toBe(2);
        expect(parsed.data!.skipped_count).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: { in: [fg1.id, fg2.id] } } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { fg_id: { in: [fg1.id, fg2.id] } } })).toBe(0);
        await assertActivity("DELETE", "Forecast Bulk Reset:");
    });

    test("422 when fg_ids is empty", async () => {
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_ids: [], month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });

    test("422 when fg_ids exceeds 500", async () => {
        const fg_ids = Array.from({ length: 501 }, () => "11111111-1111-4111-8111-111111111111");
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_ids, month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("GET /api/app/forecast/settings", () => {
    test("200 returns the settings singleton parsed with canonical schema", async () => {
        const res = await app.request("/api/app/forecast/settings", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        expect(ResponseForecastSettingSchema.safeParse((body as { data: unknown }).data).success).toBe(true);
    });
});

describe("PUT /api/app/forecast/settings", () => {
    test("200 updates use_lead_time and logs UPDATE", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(settingsToken),
            body: JSON.stringify({ use_lead_time: true }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastSettingSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.use_lead_time).toBe(true);
        const stored = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        expect(stored!.use_lead_time).toBe(true);
        expect(stored!.updated_by).toBe(ROUTE_ACTOR_EMAIL);
        await assertActivity("UPDATE", "Forecast Setting:");
    });

    test("422 when use_lead_time missing", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(settingsToken),
            body: JSON.stringify({}),
        });
        expect(res.status).toBe(422);
    });
});
