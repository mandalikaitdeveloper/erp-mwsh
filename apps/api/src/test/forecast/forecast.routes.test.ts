import { describe, test, expect, beforeAll, beforeEach, afterEach } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import prisma from "../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";
import type { LogActivities } from "@prisma/client";
import {
    QueryForecastSchema,
    ResponseForecastSchema,
    ResponseForecastRunEnqueueSchema,
    ResponseForecastRunStatusSchema,
    ResponseForecastMutationSchema,
    ResponseForecastCountSchema,
    ResponseForecastResetSchema,
    ResponseForecastReportSchema,
} from "@erp/shared/forecast/forecast.schema";
import { z } from "zod";
import { parse } from "csv-parse/sync";
import { TOKO_120, useOutletSales } from "./forecast.outlet-sales.fixture.js";
import { GLOBAL_FORECAST_RUN_LOCK_KEY, getForecastRunQueue } from "../../modules/application/forecast/run/queue/run.queue.js";
import { redisClient } from "../../config/redis.js";
import { run as runForecast } from "../../modules/application/forecast/forecast.service.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let unfinalizeToken: string;

const ROUTE_ACTOR_EMAIL = "forecast-route@test.local";
const FG_PREFIX = "FC-ROUTE-";
const CH_PREFIX = "FC_ROUTE_";
const LIST_MATRIX_SEARCH = "Forecast RT LIST";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
const ForecastListEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        items: ResponseForecastSchema.array(),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().positive(),
        query: QueryForecastSchema,
    }),
});

const endpointAuthCases = [
    { name: "run", path: "/api/app/forecast/run", method: "POST" as const, body: { start_month: 1, start_year: 2026 }, deniedToken: () => readToken },
    { name: "list", path: "/api/app/forecast", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "Pure CSV export", path: "/api/app/forecast/export?export_mode=PURE&export_columns=fg_code", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "CSV export", path: "/api/app/forecast/export?export_columns=fg_name,fg_code", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "detail", path: "/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026", method: "GET" as const, deniedToken: () => runToken },
    { name: "manual update", path: "/api/app/forecast/manual-update", method: "PATCH" as const, body: { fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, additional_ratio: 5 }, deniedToken: () => readToken },
    { name: "safety ratio", path: "/api/app/forecast/safety-ratio", method: "PATCH" as const, body: { fg_id: "11111111-1111-4111-8111-111111111111", month: 1, year: 2026, add_ss_ratio: 5 }, deniedToken: () => readToken },
    { name: "Others safety percentage", path: "/api/app/forecast/others/safety-percentage", method: "PATCH" as const, body: { fg_slug: "forecast-fixture", safety_percentage: 25 }, deniedToken: () => readToken },
    { name: "finalize", path: "/api/app/forecast/finalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "Others finalize", path: "/api/app/forecast/others/finalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "unfinalize", path: "/api/app/forecast/unfinalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => finalizeToken },
    { name: "Others unfinalize", path: "/api/app/forecast/others/unfinalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => finalizeToken },
    { name: "delete period", path: "/api/app/forecast/period?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "reset FG", path: "/api/app/forecast/reset/11111111-1111-4111-8111-111111111111?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "bulk reset", path: "/api/app/forecast/bulk-reset", method: "PATCH" as const, body: { fg_slugs: ["forecast-fixture"], month: 1, year: 2026 }, deniedToken: () => readToken },
] as const;

async function cleanupRouteFixtures() {
    await redisClient.del(GLOBAL_FORECAST_RUN_LOCK_KEY);
    const runJobs = await getForecastRunQueue().getJobs(["waiting", "active", "completed", "failed", "delayed"]);
    await Promise.all(runJobs.map((job) => job.remove().catch(() => undefined)));
    await prisma.loggingActivity.deleteMany({ where: { email: ROUTE_ACTOR_EMAIL } });
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: "fc-route-member-order-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { slug: { startsWith: "fc-route-filter-" } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: "TEST-ROUTE-GROUP-SALES-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

async function restoreRouteForecastSetting() {
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, use_lead_time: false, updated_by: null },
        update: {
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            updated_by: null,
        },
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
    unfinalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:unfinalize"], is_system: false, email: ROUTE_ACTOR_EMAIL });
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

async function seedRouteListFixtures() {
    const fgs = await Promise.all([
        seedFgWithHistory("LIST-A"),
        seedFgWithHistory("LIST-B"),
        seedFgWithHistory("LIST-C"),
    ]);
    const anchorPeriods = [
        { fg: fgs[0]!, status: "DRAFT" as const, need_produce: 10 },
        { fg: fgs[1]!, status: "ADJUSTED" as const, need_produce: 10 },
        { fg: fgs[2]!, status: "FINALIZED" as const, need_produce: 30 },
    ];
    const periods = [
        { month: 11, year: 2026 },
        { month: 12, year: 2026 },
        { month: 1, year: 2027 },
    ];

    for (const { fg, status, need_produce } of anchorPeriods) {
        for (const [index, period] of periods.entries()) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id,
                    ...period,
                    status: index === 0 ? status : index === 1 ? "FINALIZED" : "ADJUSTED",
                    base_forecast: need_produce,
                    final_forecast: need_produce,
                    system_ratio: 0,
                    additional_ratio: 0,
                    need_produce,
                    is_actionable: index === 0,
                    forecast_for: new Date(`${period.year}-${String(period.month).padStart(2, "0")}-01T00:00:00.000Z`),
                    generated_in: new Date("2026-10-01T00:00:00.000Z"),
                },
            });
        }
    }

    return fgs;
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

describe("forecast route group sales ordering", () => {
    test("returns the highest last-month sales group first across pages without rank fields", async () => {
        const a = await seedFgWithHistory("SALES-A");
        const b = await seedFgWithHistory("SALES-B");
        for (const [fg, name] of [[a, "Alpha"], [b, "Beta"]] as const) {
            const group = await prisma.forecastGroup.create({ data: {
                name, name_key: `TEST-ROUTE-GROUP-SALES-${name.toUpperCase()}`,
            } });
            await prisma.finishGoodForecastParam.update({
                where: { fg_id: fg.id },
                data: { forecast_group_id: group.id, forecast_role: "MAIN_BOTTLE" },
            });
        }
        await prisma.fGIssuance.updateMany({
            where: { fg_id: b.id, year: 2025, month: 12 }, data: { qty: 500 },
        });
        for (const [page, expectedFg] of [[1, b], [2, a]] as const) {
            const res = await app.request(
                `/api/app/forecast?search=${FG_PREFIX}SALES&start_month=1&start_year=2026&horizon=1&take=1&page=${page}`,
                { headers: auth(readToken) },
            );
            expect(res.status).toBe(200);
            const payload = ForecastListEnvelopeSchema.parse(await res.json());
            expect(payload.data.items[0]?.fg_code).toBe(expectedFg.code);
            expect(payload.data.total).toBe(2);
            expect(payload.data.items[0]?.forecast_group).toEqual({
                id: expect.any(String), name: page === 1 ? "Beta" : "Alpha", role: "MAIN_BOTTLE",
            });
        }
    });

    test("returns main perfume before Atomizer and Display across pages", async () => {
        const group = await prisma.forecastGroup.create({
            data: {
                name: "Product order",
                name_key: "TEST-ROUTE-GROUP-SALES-MEMBER-ORDER",
            },
        });
        const specs = [
            {
                suffix: "MEMBER-Z-MAIN",
                category: "PERFUME INTENSE",
                size: 120,
                role: "SINGLE",
            },
            {
                suffix: "MEMBER-B-ATOM",
                category: "Atomizer",
                size: 10,
                role: "ATOMIZER",
            },
            {
                suffix: "MEMBER-A-DISPLAY",
                category: "Display Parfum",
                size: 120,
                role: "MAIN_BOTTLE",
            },
        ] as const;
        const expected = [];
        for (const [index, spec] of specs.entries()) {
            const fg = await seedFgWithHistory(spec.suffix);
            const category = await prisma.finishGoodCategory.create({
                data: {
                    slug: `fc-route-member-order-${index}`,
                    name: spec.category,
                },
            });
            const size = await prisma.finishGoodSize.upsert({
                where: { size: spec.size },
                create: { size: spec.size },
                update: {},
            });
            await prisma.finishGood.update({
                where: { id: fg.id },
                data: { category_id: category.id, size_id: size.id },
            });
            await prisma.finishGoodForecastParam.update({
                where: { fg_id: fg.id },
                data: { forecast_group_id: group.id, forecast_role: spec.role },
            });
            expected.push(fg.code);
        }

        const actual = [];
        for (let page = 1; page <= expected.length; page++) {
            const res = await app.request(
                `/api/app/forecast?search=${FG_PREFIX}MEMBER-&start_month=1&start_year=2026&horizon=1&take=1&page=${page}`,
                { headers: auth(readToken) },
            );
            expect(res.status).toBe(200);
            const raw: unknown = await res.json();
            const payload = ForecastListEnvelopeSchema.parse(raw);
            expect(payload.data.total).toBe(expected.length);
            expect(payload.data.items[0]).not.toHaveProperty("group_rank");
            actual.push(payload.data.items[0]?.fg_code);
        }
        expect(actual).toEqual(expected);
    });
});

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

describe("GET /api/app/forecast/export selected columns", () => {
    test("returns CSV with the requested order", async () => {
        const response = await app.request("/api/app/forecast/export?search=NO-REPORT-FIXTURE&export_columns=fg_name,fg_code", { headers: auth(readToken) });
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toContain("text/csv");
        expect((await response.text()).trim()).toBe("NAMA FG,SIZE,TYPE,KODE");
    });
    test.each(["unknown", "fg_name,fg_name", "fg_code,"])("rejects invalid export columns %s", async (columns) => {
        const response = await app.request(`/api/app/forecast/export?export_columns=${encodeURIComponent(columns)}`, { headers: auth(readToken) });
        expect(response.status).toBe(422);
    });
});

describe("GET /api/app/forecast list window (AC9, AB1)", () => {
    test("the list route still enforces the bound; the default take 25 counts in the window", async () => {
        for (const query of ["page=401", "page=21&take=500", "page=10001&take=1"]) {
            const res = await app.request(`/api/app/forecast?${query}`, { headers: auth(superToken) });
            expect(res.status).toBe(422);
            const body = (await res.json()) as { code: string; details: Array<{ path: Array<string | number> }> };
            expect(body.code).toBe("VALIDATION_ERROR");
            expect(body.details[0]?.path).toEqual(["page"]);
        }
        expect((await app.request("/api/app/forecast?page=400", { headers: auth(superToken) })).status).toBe(200);
    });

    test("the routes derived with .pick still load: the missing month answers 422, not a 500", async () => {
        const res = await app.request("/api/app/forecast/period?year=2026", { method: "DELETE", headers: auth(finalizeToken) });
        expect(res.status).toBe(422);
    });
});

describe("GET /api/app/forecast", () => {
    test("accepts is_others=true from the URL and retains regular-list default", async () => {
        const regularFg = await seedFgWithHistory("FILTER-REGULAR");
        const othersFg = await seedFgWithHistory("FILTER-OTHERS");
        await prisma.finishGood.update({
            where: { id: othersFg.id },
            data: { is_others: true },
        });
        await prisma.forecast.createMany({
            data: [regularFg, othersFg].map((fg) => ({
                fg_id: fg.id,
                month: 1,
                year: 2026,
                status: "DRAFT",
                base_forecast: 10,
                final_forecast: 10,
                need_produce: 10,
                forecast_for: new Date("2026-01-01T00:00:00.000Z"),
                generated_in: new Date("2025-12-01T00:00:00.000Z"),
            })),
        });

        const othersRes = await app.request(
            "/api/app/forecast?search=FC-ROUTE-FILTER&is_others=true&start_month=1&start_year=2026&horizon=1",
            { headers: auth(readToken) },
        );
        expect(othersRes.status).toBe(200);
        const othersData = ForecastListEnvelopeSchema.parse(await othersRes.json()).data;
        expect(othersData.total).toBe(1);
        expect(othersData.items.map((item) => item.fg_code)).toEqual([othersFg.code]);
        expect(othersData.query.is_others).toBe(true);

        const regularRes = await app.request(
            "/api/app/forecast?search=FC-ROUTE-FILTER&start_month=1&start_year=2026&horizon=1",
            { headers: auth(readToken) },
        );
        expect(regularRes.status).toBe(200);
        const regularData = ForecastListEnvelopeSchema.parse(await regularRes.json()).data;
        expect(regularData.total).toBe(1);
        expect(regularData.items.map((item) => item.fg_code)).toEqual([regularFg.code]);
        expect(regularData.query.is_others).toBeUndefined();
    });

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

    test("returns the requested page and canonical query envelope", async () => {
        await seedRouteListFixtures();
        const res = await app.request(
            `/api/app/forecast?search=${encodeURIComponent(LIST_MATRIX_SEARCH)}&sortBy=code&sortOrder=asc&page=2&take=1&start_month=11&start_year=2026&horizon=2`,
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(200);
        const body = ForecastListEnvelopeSchema.parse(await res.json());
        expect(body).toMatchObject({ status: "success" });
        expect(body.data).toMatchObject({ total: 3, page: 2, take: 1 });
        expect(body.data.items).toHaveLength(1);
        expect(body.data.query).toEqual({
            search: LIST_MATRIX_SEARCH,
            sortBy: "code",
            sortOrder: "asc",
            page: 2,
            take: 1,
            start_month: 11,
            start_year: 2026,
            horizon: 2,
        });
        const item = body.data.items[0]!;
        expect(item.fg_code).toBe("FC-ROUTE-LIST-B");
        expect(item.monthly_data.map(({ month, year }) => ({ month, year }))).toEqual([
            { month: 11, year: 2026 },
            { month: 12, year: 2026 },
        ]);
        // The screen read returns 13 Sales History months for the display filter and MoM.
        expect(item.sales_history).toHaveLength(13);
    });

    test("searches by FG code and name", async () => {
        await seedRouteListFixtures();

        const codeRes = await app.request(
            "/api/app/forecast?search=FC-ROUTE-LIST-B&start_month=11&start_year=2026&horizon=1",
            { headers: auth(readToken) },
        );
        expect(codeRes.status).toBe(200);
        const codeData = ForecastListEnvelopeSchema.parse(await codeRes.json()).data;
        expect(codeData.total).toBe(1);
        expect(codeData.items.map((item) => item.fg_code)).toEqual(["FC-ROUTE-LIST-B"]);

        const nameRes = await app.request(
            "/api/app/forecast?search=Forecast%20RT%20LIST-C&start_month=11&start_year=2026&horizon=1",
            { headers: auth(readToken) },
        );
        expect(nameRes.status).toBe(200);
        const nameData = ForecastListEnvelopeSchema.parse(await nameRes.json()).data;
        expect(nameData.total).toBe(1);
        expect(nameData.items.map((item) => item.fg_code)).toEqual(["FC-ROUTE-LIST-C"]);
    });

    test("filters status using only the anchor period and keeps all horizon statuses", async () => {
        await seedRouteListFixtures();
        const res = await app.request(
            `/api/app/forecast?search=${encodeURIComponent(LIST_MATRIX_SEARCH)}&status=ADJUSTED&start_month=11&start_year=2026&horizon=3`,
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(200);
        const data = ForecastListEnvelopeSchema.parse(await res.json()).data;
        expect(data.total).toBe(1);
        const item = data.items[0]!;
        expect(item.fg_code).toBe("FC-ROUTE-LIST-B");
        expect(item.monthly_data.map(({ month, year, status }) => ({ month, year, status }))).toEqual([
            { month: 11, year: 2026, status: "ADJUSTED" },
            { month: 12, year: 2026, status: "FINALIZED" },
            { month: 1, year: 2027, status: "ADJUSTED" },
        ]);
    });

    test("sorts by code in ascending and descending order", async () => {
        await seedRouteListFixtures();
        const request = (sortOrder: "asc" | "desc") => app.request(
            `/api/app/forecast?search=${encodeURIComponent(LIST_MATRIX_SEARCH)}&sortBy=code&sortOrder=${sortOrder}&start_month=11&start_year=2026&horizon=1`,
            { headers: auth(readToken) },
        );

        const ascRes = await request("asc");
        const ascData = ForecastListEnvelopeSchema.parse(await ascRes.json()).data;
        expect(ascRes.status).toBe(200);
        expect(ascData.items.map((item) => item.fg_code)).toEqual([
            "FC-ROUTE-LIST-A", "FC-ROUTE-LIST-B", "FC-ROUTE-LIST-C",
        ]);

        const descRes = await request("desc");
        const descData = ForecastListEnvelopeSchema.parse(await descRes.json()).data;
        expect(descRes.status).toBe(200);
        expect(descData.items.map((item) => item.fg_code)).toEqual([
            "FC-ROUTE-LIST-C", "FC-ROUTE-LIST-B", "FC-ROUTE-LIST-A",
        ]);
    });

    test("sorts by need_produce both ways with code then ID tie-breaks", async () => {
        const fgs = await seedRouteListFixtures();
        const tiedByCode = fgs.slice(0, 2).sort((a, b) =>
            a.code.localeCompare(b.code) || a.id.localeCompare(b.id),
        );
        const request = (sortOrder: "asc" | "desc") => app.request(
            `/api/app/forecast?search=${encodeURIComponent(LIST_MATRIX_SEARCH)}&sortBy=need_produce&sortOrder=${sortOrder}&start_month=11&start_year=2026&horizon=1`,
            { headers: auth(readToken) },
        );

        const ascRes = await request("asc");
        const ascData = ForecastListEnvelopeSchema.parse(await ascRes.json()).data;
        expect(ascRes.status).toBe(200);
        expect(ascData.items.map((item) => item.need_produce)).toEqual([10, 10, 30]);
        expect(ascData.items.slice(0, 2).map((item) => item.fg_code)).toEqual(
            tiedByCode.map((fg) => fg.code),
        );

        const descRes = await request("desc");
        const descData = ForecastListEnvelopeSchema.parse(await descRes.json()).data;
        expect(descRes.status).toBe(200);
        expect(descData.items.map((item) => item.need_produce)).toEqual([30, 10, 10]);
        expect(descData.items.slice(1).map((item) => item.fg_code)).toEqual(
            tiedByCode.map((fg) => fg.code),
        );
    });

    test("applies combined filters across a year boundary without dropping horizon rows", async () => {
        await seedRouteListFixtures();
        const res = await app.request(
            "/api/app/forecast?search=LIST-A&status=DRAFT&sortBy=need_produce&sortOrder=desc&page=1&take=1&start_month=11&start_year=2026&horizon=3",
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(200);
        const body = ForecastListEnvelopeSchema.parse(await res.json());
        expect(body.status).toBe("success");
        expect(body.data.total).toBe(1);
        expect(body.data.page).toBe(1);
        expect(body.data.take).toBe(1);
        expect(body.data.query).toEqual({
            search: "LIST-A",
            status: "DRAFT",
            sortBy: "need_produce",
            sortOrder: "desc",
            start_month: 11,
            start_year: 2026,
            horizon: 3,
            page: 1,
            take: 1,
        });
        const item = body.data.items[0]!;
        expect(item.fg_code).toBe("FC-ROUTE-LIST-A");
        expect(item.monthly_data.map(({ month, year, status }) => ({ month, year, status }))).toEqual([
            { month: 11, year: 2026, status: "DRAFT" },
            { month: 12, year: 2026, status: "FINALIZED" },
            { month: 1, year: 2027, status: "ADJUSTED" },
        ]);
    });
});

describe("PATCH /api/app/forecast/others/safety-percentage", () => {
    test("updates only an Others FG, validates response and logs activity", async () => {
        const others = await seedFgWithHistory("SAFETY-OTHERS");
        const regular = await seedFgWithHistory("SAFETY-REGULAR");
        await prisma.finishGood.update({ where: { id: others.id }, data: { is_others: true } });

        const response = await app.request("/api/app/forecast/others/safety-percentage", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: others.slug, safety_percentage: 35 }),
        });
        expect(response.status).toBe(200);
        const payload: unknown = await response.json();
        const result = z.object({
            status: z.literal("success"),
            data: ResponseForecastMutationSchema,
        }).parse(payload);
        expect(result.data.message).toContain("berhasil");
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: others.id },
        })).safety_percentage)).toBe(35);

        const activity = await prisma.loggingActivity.findFirst({
            where: { email: ROUTE_ACTOR_EMAIL, description: { contains: others.slug } },
        });
        expect(activity).toMatchObject({ activity: "UPDATE" satisfies LogActivities });

        const regularResponse = await app.request("/api/app/forecast/others/safety-percentage", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: regular.slug, safety_percentage: 35 }),
        });
        expect(regularResponse.status).toBe(400);
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: regular.id },
        })).safety_percentage)).toBe(0);
    });

    test("AB2: a stored % Safety of 30 changes no read of the Others list: safety 0, no Toko, no Gudang (BR4)", async () => {
        const others = await seedFgWithHistory("SAFETY-AB2");
        await prisma.finishGood.update({ where: { id: others.id }, data: { is_others: true } });
        await prisma.forecast.create({
            data: {
                fg_id: others.id, month: 1, year: 2026, status: "DRAFT", model_used: "LINEAR_REGRESSION",
                base_forecast: 500, final_forecast: 500, is_actionable: true,
                forecast_for: new Date(Date.UTC(2026, 0, 1)), generated_in: new Date(Date.UTC(2026, 0, 1)),
            },
        });
        const previous = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { warehouse_safety_others_percentage: true } });
        const pin = (value: number) => prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, warehouse_safety_others_percentage: value }, update: { warehouse_safety_others_percentage: value } });
        // Sales M−1 (December 2025) is 112, so a 20 % Gudang would add 22 for a regular FG.
        await pin(20);
        try {
            const patch = await app.request("/api/app/forecast/others/safety-percentage", {
                method: "PATCH",
                headers: json(adjustToken),
                body: JSON.stringify({ fg_slug: others.slug, safety_percentage: 30 }),
            });
            expect(patch.status).toBe(200);
            expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: others.id } })).safety_percentage)).toBe(30);

            const list = await app.request(`/api/app/forecast?search=${others.code}&is_others=true&start_month=1&start_year=2026&horizon=1`, { headers: json(readToken) });
            expect(list.status).toBe(200);
            const body = z.object({ data: z.object({ items: z.array(ResponseForecastSchema) }) }).parse(await list.json());
            const row = body.data.items.find(item => item.fg_slug === others.slug)!;
            expect(row).toMatchObject({ safety_stock: 0, safety_stock_outlet: 0, safety_stock_warehouse: 0, safety_percentage: 0, safety_stock_summary: null });
            expect(row.monthly_data[0]).toMatchObject({ gross_forecast: 500, safety_addition: 0 });
        } finally {
            await pin(previous?.warehouse_safety_others_percentage ?? 0);
        }
    });

    test("rejects a PENDING Others FG", async () => {
        const pendingOthers = await seedFgWithHistory("SAFETY-PENDING-OTHERS");
        await prisma.finishGood.update({
            where: { id: pendingOthers.id },
            data: { is_others: true, status: "PENDING" },
        });

        const response = await app.request("/api/app/forecast/others/safety-percentage", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: pendingOthers.slug, safety_percentage: 35 }),
        });

        expect(response.status).toBe(404);
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: pendingOthers.id },
        })).safety_percentage)).toBe(0);
    });
});

describe("PATCH /api/app/forecast/others/finalize", () => {
    test("finalizes eligible FG Others rows only", async () => {
        const others = await seedFgWithHistory("FINALIZE-OTHERS");
        const regular = await seedFgWithHistory("FINALIZE-REGULAR");
        const pendingOthers = await seedFgWithHistory("FINALIZE-PENDING");
        await prisma.finishGood.updateMany({
            where: { id: { in: [others.id, pendingOthers.id] } },
            data: { is_others: true },
        });
        await prisma.finishGood.update({
            where: { id: pendingOthers.id },
            data: { status: "PENDING" },
        });
        await prisma.forecast.createMany({
            data: [
                { fg_id: others.id, month: 9, year: 2026, status: "ADJUSTED", base_forecast: 10, final_forecast: 10, forecast_for: new Date("2026-09-01T00:00:00.000Z"), generated_in: new Date("2026-08-01T00:00:00.000Z") },
                { fg_id: regular.id, month: 9, year: 2026, status: "DRAFT", base_forecast: 20, final_forecast: 20, forecast_for: new Date("2026-09-01T00:00:00.000Z"), generated_in: new Date("2026-08-01T00:00:00.000Z") },
                { fg_id: pendingOthers.id, month: 9, year: 2026, status: "DRAFT", base_forecast: 30, final_forecast: 30, forecast_for: new Date("2026-09-01T00:00:00.000Z"), generated_in: new Date("2026-08-01T00:00:00.000Z") },
            ],
        });

        const response = await app.request("/api/app/forecast/others/finalize", {
            method: "PATCH",
            headers: json(finalizeToken),
            body: JSON.stringify({ month: 9, year: 2026 }),
        });

        expect(response.status).toBe(200);
        const payload: unknown = await response.json();
        const result = z.object({
            status: z.literal("success"),
            data: ResponseForecastCountSchema,
        }).parse(payload);
        expect(result.data.count).toBe(1);
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: others.id, month: 9, year: 2026 } },
        })).status).toBe("FINALIZED");
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: regular.id, month: 9, year: 2026 } },
        })).status).toBe("DRAFT");
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: pendingOthers.id, month: 9, year: 2026 } },
        })).status).toBe("DRAFT");
        expect(await prisma.loggingActivity.count({
            where: { email: ROUTE_ACTOR_EMAIL, description: { contains: "Others Finalize" } },
        })).toBe(1);
    });
});

describe("POST /api/app/forecast/run", () => {
    test("202 enqueues a seeded FG without running the engine in the request", async () => {
        const fg = await seedFgWithHistory("RUN");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 2 }),
        });
        expect(res.status).toBe(202);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastRunEnqueueSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.state).toBe("queued");
        const stored = await prisma.forecast.findMany({ where: { fg_id: fg.id } });
        expect(stored.length).toBe(0);

        const statusRes = await app.request(
            `/api/app/forecast/run/${parsed.data!.jobId}`,
            { headers: auth(runToken) },
        );
        expect(statusRes.status).toBe(200);
        const statusBody = await statusRes.json() as { data: unknown };
        expect(ResponseForecastRunStatusSchema.safeParse(statusBody.data).success).toBe(true);
    });

    test("202 defers engine validation failures to the worker", async () => {
        const fg = await seedFgWithHistory("RUN0");
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_slug: fg.slug, start_month: 2, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(202);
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

    test("202 defers target lookup to the worker", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ fg_slug: "missing-forecast-fg", start_month: 1, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(202);
    });

    test("404 for an unknown run job", async () => {
        const res = await app.request(`/api/app/forecast/run/${crypto.randomUUID()}`, {
            headers: auth(runToken),
        });
        expect(res.status).toBe(404);
    });
});

describe("GET /api/app/forecast/:fg_id", () => {
    test("200 returns the detail DTO for a run period with horizon-controlled monthly_data", async () => {
        const fg = await seedFgWithHistory("DET");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 3 }, ROUTE_ACTOR_EMAIL);
        const res = await app.request(`/api/app/forecast/${fg.slug}?month=1&year=2026&horizon=3`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json() as unknown;
        const parsed = ResponseForecastSchema.safeParse((body as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data!.monthly_data).toHaveLength(3);
        expect(parsed.data!.sales_history).toHaveLength(13);
        expect(parsed.data!.fg_slug).toBe(fg.slug);
    });

    test("404 when no forecast exists for the period", async () => {
        const fg = await seedFgWithHistory("DET0");
        const res = await app.request(`/api/app/forecast/${fg.slug}?month=5&year=2026`, { headers: auth(readToken) });
        expect(res.status).toBe(404);
    });

    test("422 when month/year missing", async () => {
        const fg = await seedFgWithHistory("DET1");
        const res = await app.request(`/api/app/forecast/${fg.slug}`, { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });

    test("404 when fg_slug does not exist", async () => {
        const res = await app.request("/api/app/forecast/not-a-uuid?month=1&year=2026", { headers: auth(readToken) });
        expect(res.status).toBe(404);
    });

    test("422 when horizon exceeds the allowed maximum", async () => {
        const res = await app.request("/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026&horizon=13", { headers: auth(readToken) });
        expect(res.status).toBe(422);
    });
});

describe("GET list and detail: safety addition per PERCENTAGE month (BR24, BR27)", () => {
    test("AC24: list, detail, report print and CSV, and export show Toko 120 + Gudang 160 in M1–M3 of the AC8 FG (PURE and DISPLAY; n 3, then n 2)", async () => {
        // The AC8 FG: Lainnya p 20, window 1, Sales M−1 800 → Gudang 160; a real Outlet Sales file → Toko 120; stock 500; FC Safety 150.
        const code = `${FG_PREFIX}PCT3`;
        const outletSales = await useOutletSales({ outletCode: `${FG_PREFIX}TOKO`, months: [{ year: 2026, month: 10 }] });
        // The whole setup sits in the try: a failed step still restores the Outlet Sales fixture, and a failed settings restore does not skip it (T06).
        const scopeColumns = {
            warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
        } as const;
        let previous: Awaited<ReturnType<typeof prisma.forecastSetting.findUniqueOrThrow<{ where: { id: 1 }; select: typeof scopeColumns }>>> | undefined;
        try {
            await outletSales.addProducts([code]);
            const fg = await prisma.finishGood.create({ data: { code, slug: code.toLowerCase(), name: "Forecast RT PCT3", updated_by: ROUTE_ACTOR_EMAIL } });
            for (const [month, year] of [[11, 2026], [12, 2026], [1, 2027], [2, 2027]] as const) {
                await prisma.forecast.create({
                    data: {
                        fg_id: fg.id, month, year, model_used: "PERCENTAGE", status: "DRAFT", base_forecast: 1000, final_forecast: 1000,
                        need_produce: 0, is_actionable: month === 11, forecast_for: new Date(Date.UTC(year, month - 1, 1)),
                        generated_in: new Date("2026-10-01T00:00:00.000Z"),
                    },
                });
            }
            await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: `${FG_PREFIX}LOC-PCT3`, period_month: new Date(Date.UTC(2026, 10, 1)), qty: 500 } });
            await prisma.fGSafetyStock.create({ data: { fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 150, safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: 0 } });
            const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}PCT3`, name: "RT PCT3", created_by: ROUTE_ACTOR_EMAIL } });
            await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 10, qty: 800, created_by: ROUTE_ACTOR_EMAIL } });
            previous = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 }, select: scopeColumns });
            const pinOthers = (months: number) => prisma.forecastSetting.update({ where: { id: 1 }, data: {
                warehouse_safety_others_percentage: 20, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: months,
            } });

            await pinOthers(3);

            const period = "start_month=11&start_year=2026&horizon=4";
            const columns = ["forecast-values", "total_forecast", "safety_stock", "total_demand"];
            const named = ["FC Nov 2026", "FC Des 2026", "FC Jan 2027", "FC Feb 2027", "TOTAL FORECAST", "SAFETY STOCK FC", "JML FC"];
            const expected = {
                PURE: [1280, 1280, 1280, 1000, 4840, 150, 4990],
                DISPLAY: [780, 1280, 1280, 1000, 4340, 150, 4490],
            } as const;
            const csvRows = (text: string) => z.array(z.record(z.string(), z.string())).parse(parse(text, { columns: true, bom: true, skip_empty_lines: true }));
            const postReport = (kind: "print" | "csv", mode: "PURE" | "DISPLAY") => app.request(`/api/app/forecast/report/${kind}`, {
                method: "POST", headers: json(readToken),
                body: JSON.stringify({ scope: "ALL", columns, query: { start_month: 11, start_year: 2026, horizon: 4, search: code, export_mode: mode } }),
            });

            for (const mode of ["PURE", "DISPLAY"] as const) {
                // POST /forecast/report/print
                const print = await postReport("print", mode);
                expect(print.status).toBe(200);
                const printed = ResponseForecastReportSchema.parse((await print.json() as { data: unknown }).data);
                expect(printed.columns.map((column) => column.label)).toEqual(named);
                expect(printed.columns.map((column) => printed.rows[0]?.[column.key])).toEqual([...expected[mode]]);

                // POST /forecast/report/csv
                const csv = await postReport("csv", mode);
                expect(csv.status).toBe(200);
                const csvRow = csvRows(await csv.text())[0];
                expect(named.map((label) => Number(csvRow?.[label]))).toEqual([...expected[mode]]);

                // GET /forecast/export with export_columns, then without: one row per month with the same monthly FC.
                const exported = await app.request(`/api/app/forecast/export?${period}&search=${encodeURIComponent(code)}&export_mode=${mode}&export_columns=${columns.join(",")}`, { headers: auth(readToken) });
                expect(exported.status).toBe(200);
                const exportedRow = csvRows(await exported.text())[0];
                expect(named.map((label) => Number(exportedRow?.[label]))).toEqual([...expected[mode]]);
                const monthly = await app.request(`/api/app/forecast/export?${period}&search=${encodeURIComponent(code)}&export_mode=${mode}`, { headers: auth(readToken) });
                expect(monthly.status).toBe(200);
                expect(csvRows(await monthly.text()).map((row) => Number(row[mode === "PURE" ? "PURE_FORECAST" : "FINAL_FORECAST"]))).toEqual(expected[mode].slice(0, 4));
            }

            // AC24 detail clause: for every n the detail shows the same gross and final per month as the list; Toko and Gudang show apart.
            const cases: Array<[number, number[], number[]]> = [[3, [280, 280, 280, 0], [1280, 1280, 1280, 1000]], [2, [280, 280, 0, 0], [1280, 1280, 1000, 1000]]];
            for (const [months, additions, gross] of cases) {
                await pinOthers(months);
                const list = await app.request(`/api/app/forecast?search=${encodeURIComponent(code)}&${period}`, { headers: auth(readToken) });
                expect(list.status).toBe(200);
                const listItem = ForecastListEnvelopeSchema.parse(await list.json()).data.items.find((row) => row.fg_slug === fg.slug)!;
                expect([listItem.safety_stock_outlet, listItem.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
                expect(listItem.monthly_data.map((month) => month.safety_addition)).toEqual(additions);
                expect(listItem.monthly_data.map((month) => month.gross_forecast)).toEqual(gross);

                const detail = await app.request(`/api/app/forecast/${fg.slug}?month=11&year=2026&horizon=4`, { headers: auth(readToken) });
                expect(detail.status).toBe(200);
                const detailData = ResponseForecastSchema.parse((await detail.json() as { data: unknown }).data);
                expect([detailData.safety_stock_outlet, detailData.safety_stock_warehouse]).toEqual([TOKO_120, 160]);
                expect(detailData.monthly_data.map((month) => month.safety_addition)).toEqual(additions);
                expect(detailData.monthly_data.map((month) => month.gross_forecast)).toEqual(gross);
                expect(detailData.monthly_data.map((month) => month.final_forecast)).toEqual(listItem.monthly_data.map((month) => month.final_forecast));
            }
            // The n 3 detail: final 780 in M1 (stock 500 leaves 780 of 1,280).
            await pinOthers(3);
            const detail3 = ResponseForecastSchema.parse(((await (await app.request(`/api/app/forecast/${fg.slug}?month=11&year=2026&horizon=4`, { headers: auth(readToken) })).json()) as { data: unknown }).data);
            expect(detail3.monthly_data.map((month) => month.final_forecast)).toEqual([780, 1280, 1280, 1000]);
        } finally {
            // The Outlet Sales fixture is restored even when the settings restore fails.
            try {
                if (previous) await prisma.forecastSetting.update({ where: { id: 1 }, data: previous });
            } finally {
                await outletSales.restore();
            }
        }
    });
});

describe("PATCH /api/app/forecast/manual-update", () => {
    test("200 stores additional_ratio and logs UPDATE", async () => {
        const fg = await seedFgWithHistory("MU");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, additional_ratio: 10 }),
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
            body: JSON.stringify({ fg_slug: "missing-forecast-fg", month: 1, year: 2000, additional_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });

    test("rejects manual update for a PENDING Others FG", async () => {
        const pendingOthers = await seedFgWithHistory("MANUAL-PENDING-OTHERS");
        await prisma.finishGood.update({
            where: { id: pendingOthers.id },
            data: { is_others: true, status: "PENDING" },
        });

        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({
                fg_slug: pendingOthers.slug,
                month: 1,
                year: 2026,
                final_forecast: 10,
            }),
        });

        expect(res.status).toBe(404);
        expect(await prisma.forecast.count({ where: { fg_id: pendingOthers.id } })).toBe(0);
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
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, additional_ratio: 10 }),
        });
        expect(res.status).toBe(409);
    });
});

describe("PATCH /api/app/forecast/safety-ratio", () => {
    test("200 stores add_ss_ratio and logs UPDATE", async () => {
        const fg = await seedFgWithHistory("SR");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, add_ss_ratio: 7 }),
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
            body: JSON.stringify({ fg_slug: "missing-forecast-fg", month: 1, year: 2000, add_ss_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });

    test("404 for an FG outside ACTIVE/FAVOURITE, like the manual edit", async () => {
        const fg = await seedFgWithHistory("SRD");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "PENDING" } });
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, add_ss_ratio: 7 }),
        });
        expect(res.status).toBe(404);
        const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id: fg.id, month: 1, year: 2026 } });
        expect(Number(ss?.additional_ratio ?? 0)).toBe(0);
    });

    test("409 when period is already FINALIZED", async () => {
        const fg = await seedFgWithHistory("SRF");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        const res = await app.request("/api/app/forecast/safety-ratio", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, add_ss_ratio: 7 }),
        });
        expect(res.status).toBe(409);
    });
});

describe("PATCH /api/app/forecast/finalize", () => {
    test("200 finalizes a run period and logs UPDATE", async () => {
        const fg = await seedFgWithHistory("FIN");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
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

describe("PATCH /api/app/forecast/unfinalize", () => {
    const periodRow = (fgId: string, status: "DRAFT" | "ADJUSTED" | "FINALIZED", adjusted: boolean, month = 9) => ({
        fg_id: fgId, month, year: 2026, status, base_forecast: 10, final_forecast: 10,
        adjusted_at: adjusted ? new Date("2026-08-15T00:00:00.000Z") : null,
        forecast_for: new Date(`2026-${String(month).padStart(2, "0")}-01T00:00:00.000Z`),
        generated_in: new Date("2026-08-01T00:00:00.000Z"),
    });

    test("restores FINALIZED rows to ADJUSTED/DRAFT for the period only and logs UPDATE", async () => {
        const adjusted = await seedFgWithHistory("UNFIN-ADJ");
        const draft = await seedFgWithHistory("UNFIN-DRAFT");
        await prisma.forecast.createMany({
            data: [
                periodRow(adjusted.id, "FINALIZED", true),
                periodRow(draft.id, "FINALIZED", false),
                periodRow(draft.id, "FINALIZED", false, 10),
            ],
        });

        const res = await app.request("/api/app/forecast/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken),
            body: JSON.stringify({ month: 9, year: 2026 }),
        });

        expect(res.status).toBe(200);
        const parsed = z.object({ status: z.literal("success"), data: ResponseForecastCountSchema }).parse(await res.json());
        expect(parsed.data.count).toBe(2);
        const status = async (fgId: string, month: number) => (await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fgId, month, year: 2026 } },
        })).status;
        expect(await status(adjusted.id, 9)).toBe("ADJUSTED");
        expect(await status(draft.id, 9)).toBe("DRAFT");
        expect(await status(draft.id, 10)).toBe("FINALIZED");
        await assertActivity("UPDATE", "Forecast Unfinalize:");
    });

    test("unfinalized period accepts a manual update again", async () => {
        const fg = await seedFgWithHistory("UNFIN-EDIT");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        await app.request("/api/app/forecast/finalize", {
            method: "PATCH", headers: json(finalizeToken), body: JSON.stringify({ month: 1, year: 2026 }),
        });
        const blocked = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, final_forecast: 999 }),
        });
        expect(blocked.status).toBe(409);

        const unfinalized = await app.request("/api/app/forecast/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken), body: JSON.stringify({ month: 1, year: 2026 }),
        });
        expect(unfinalized.status).toBe(200);

        const edited = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slug: fg.slug, month: 1, year: 2026, final_forecast: 999 }),
        });
        expect(edited.status).toBe(200);
        const stored = await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
        });
        expect(stored.status).toBe("ADJUSTED");
        expect(Number(stored.final_forecast)).toBe(999);
    });

    test("200 on a period without FINALIZED rows is a no-op returning count 0", async () => {
        const res = await app.request("/api/app/forecast/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken),
            body: JSON.stringify({ month: 11, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const parsed = z.object({ status: z.literal("success"), data: ResponseForecastCountSchema }).parse(await res.json());
        expect(parsed.data.count).toBe(0);
    });

    test("403 for a caller holding forecast:finalize and forecast:adjust but not forecast:unfinalize", async () => {
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:finalize", "forecast:adjust"], is_system: false, email: ROUTE_ACTOR_EMAIL });
        const res = await app.request("/api/app/forecast/unfinalize", {
            method: "PATCH", headers: json(token), body: JSON.stringify({ month: 9, year: 2026 }),
        });
        expect(res.status).toBe(403);
    });

    test("422 when month missing", async () => {
        const res = await app.request("/api/app/forecast/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken), body: JSON.stringify({ year: 2026 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/others/unfinalize", () => {
    test("unfinalizes FG Others rows only", async () => {
        const others = await seedFgWithHistory("UNFIN-OTHERS");
        const regular = await seedFgWithHistory("UNFIN-REGULAR");
        const deleted = await seedFgWithHistory("UNFIN-DELETED");
        await prisma.finishGood.update({ where: { id: deleted.id }, data: { is_others: true, deleted_at: new Date() } });
        await prisma.finishGood.update({ where: { id: others.id }, data: { is_others: true } });
        const row = (fgId: string) => ({
            fg_id: fgId, month: 9, year: 2026, status: "FINALIZED" as const, base_forecast: 10, final_forecast: 10,
            forecast_for: new Date("2026-09-01T00:00:00.000Z"), generated_in: new Date("2026-08-01T00:00:00.000Z"),
        });
        await prisma.forecast.createMany({ data: [row(others.id), row(regular.id), row(deleted.id)] });

        const res = await app.request("/api/app/forecast/others/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken), body: JSON.stringify({ month: 9, year: 2026 }),
        });

        expect(res.status).toBe(200);
        const parsed = z.object({ status: z.literal("success"), data: ResponseForecastCountSchema }).parse(await res.json());
        // Reopen scope follows the captured classification (legacy rows fall back to
        // current master), so an Others row that became PENDING/deleted is reopened
        // too; a non-Others row never is.
        expect(parsed.data.count).toBe(2);
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: others.id, month: 9, year: 2026 } },
        })).status).toBe("DRAFT");
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: deleted.id, month: 9, year: 2026 } },
        })).status).toBe("DRAFT");
        expect((await prisma.forecast.findUniqueOrThrow({
            where: { fg_id_month_year: { fg_id: regular.id, month: 9, year: 2026 } },
        })).status).toBe("FINALIZED");
        await assertActivity("UPDATE", "Forecast Others Unfinalize:");
    });
});

describe("DELETE /api/app/forecast/period", () => {
    test("200 deletes the period rows and logs DELETE", async () => {
        const fg = await seedFgWithHistory("DEL");
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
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
        await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        const res = await app.request(`/api/app/forecast/reset/${fg.slug}?month=1&year=2026`, {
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

    test("404 when fg_slug does not exist", async () => {
        const res = await app.request(`/api/app/forecast/reset/${TEST_STAFF_ID}?month=1&year=2026`, {
            method: "DELETE", headers: auth(adjustToken),
        });
        expect(res.status).toBe(404);
    });

    test("422 when month/year query missing", async () => {
        const fg = await seedFgWithHistory("RST-NOQ");
        const res = await app.request(`/api/app/forecast/reset/${fg.slug}`, {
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
            await runForecast({ fg_slug: fg.slug, start_month: 1, start_year: 2026, horizon: 1 }, ROUTE_ACTOR_EMAIL);
        }
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slugs: [fg1.slug, fg2.slug], month: 1, year: 2026 }),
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

    test("422 when fg_slugs is empty", async () => {
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slugs: [], month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });

    test("422 when fg_slugs exceeds 500", async () => {
        const fg_slugs = Array.from({ length: 501 }, () => "forecast-fixture");
        const res = await app.request("/api/app/forecast/bulk-reset", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_slugs, month: 1, year: 2026 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/others/bulk-reset", () => {
    test("200 resets only Others rows and logs the scoped action", async () => {
        const others = await seedFgWithHistory("BULK-OTHERS");
        const regular = await seedFgWithHistory("BULK-REGULAR");
        await prisma.finishGood.update({ where: { id: others.id }, data: { is_others: true } });
        await prisma.forecast.createMany({
            data: [others, regular].map((fg) => ({
                fg_id: fg.id, month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: new Date(Date.UTC(2026, 5, 1)), generated_in: new Date(),
            })),
        });
        const res = await app.request("/api/app/forecast/others/bulk-reset", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ fg_slugs: [others.slug, regular.slug], month: 6, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const body = await res.json() as { data: unknown };
        expect(ResponseForecastResetSchema.parse(body.data)).toEqual({ forecast: 1, safety_stock: 0, skipped_count: 1 });
        expect(await prisma.forecast.count({ where: { fg_id: others.id } })).toBe(0);
        expect(await prisma.forecast.count({ where: { fg_id: regular.id } })).toBe(1);
        await assertActivity("DELETE", "Forecast Others Bulk Reset:");
    });

    test("requires adjust permission and validates the request", async () => {
        const denied = await app.request("/api/app/forecast/others/bulk-reset", {
            method: "PATCH", headers: json(readToken), body: JSON.stringify({ fg_slugs: ["x"], month: 6, year: 2026 }),
        });
        expect(denied.status).toBe(403);
        const invalid = await app.request("/api/app/forecast/others/bulk-reset", {
            method: "PATCH", headers: json(adjustToken), body: JSON.stringify({ fg_slugs: [], month: 6, year: 2026 }),
        });
        expect(invalid.status).toBe(422);
    });
});

describe("forecast generated-period validation", () => {
    test("run rejects the final year boundary with the existing 422 validation response before queueing", async () => {
        const response = await app.request("/api/app/forecast/run", { method: "POST", headers: json(runToken), body: JSON.stringify({ start_year: 2100, start_month: 12, horizon: 2 }) });
        expect(response.status).toBe(422);
        expect(await response.text()).toContain("Periode forecast");
        expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBeNull();
    });
    test.each(["?start_year=2100&start_month=12&horizon=2", "/export?start_year=2100&start_month=12&horizon=2", "/missing?year=2100&month=12&horizon=2"])("rejects invalid read window %s before fetching", async (path) => {
        const response = await app.request(`/api/app/forecast${path}`, { headers: auth(readToken) });
        expect(response.status).toBe(422);
        expect(await response.text()).toContain("Periode forecast");
    });
    test("December 2100 horizon one remains a valid list and CSV response", async () => {
        for (const path of ["", "/export"]) {
            const response = await app.request(`/api/app/forecast${path}?start_year=2100&start_month=12&horizon=1`, { headers: auth(readToken) });
            expect(response.status).toBe(200);
            if (path) expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
        }
    });
    test("Others propagation range returns domain 400 while General December manual edits remain valid", async () => {
        const others = await seedFgWithHistory("BOUNDARY-OTHERS");
        await prisma.finishGood.update({ where: { id: others.id }, data: { is_others: true } });
        const invalid = await app.request("/api/app/forecast/manual-update", { method: "PATCH", headers: json(adjustToken), body: JSON.stringify({ fg_slug: others.slug, year: 2100, month: 2, final_forecast: 10 }) });
        expect(invalid.status).toBe(400);
        expect(await invalid.text()).toContain("Periode forecast");
        expect(await prisma.forecast.count({ where: { fg_id: others.id } })).toBe(0);
        const fg = await seedFgWithHistory("BOUNDARY-GENERAL");
        await prisma.forecast.create({ data: { fg_id: fg.id, month: 12, year: 2100, base_forecast: 10, final_forecast: 10, is_actionable: true, forecast_for: new Date("2100-12-01"), generated_in: new Date("2100-12-01") } });
        const valid = await app.request("/api/app/forecast/manual-update", { method: "PATCH", headers: json(adjustToken), body: JSON.stringify({ fg_slug: fg.slug, year: 2100, month: 12, final_forecast: 15 }) });
        expect(valid.status).toBe(200);
    });
});

test("Forecast CSV over-cap returns a domain 400", async () => {
    await prisma.finishGood.createMany({ data: Array.from({ length: 4167 }, (_, index) => ({ code: `${FG_PREFIX}CAP-${index}`, slug: `${FG_PREFIX}cap-${index}`.toLowerCase(), name: "Export cap fixture" })) });
    const response = await app.request(`/api/app/forecast/export?search=${FG_PREFIX}CAP-&start_year=2026&start_month=1&horizon=12`, { headers: auth(readToken) });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("50.000 baris bulanan");
});

test("CSV export rejects unknown modes through query validation", async () => {
    const response = await app.request("/api/app/forecast/export?export_mode=unknown", { headers: auth(readToken) });
    expect(response.status).toBe(422);
    expect(await response.text()).toContain("Mode export forecast tidak valid");
});

describe("GET /api/app/forecast product filters", () => {
    test("filters by category_slug, size and gender, and the same filters scope reports", async () => {
        const edp = await prisma.finishGoodCategory.create({ data: { slug: "fc-route-filter-edp", name: "EDP" } });
        const edt = await prisma.finishGoodCategory.create({ data: { slug: "fc-route-filter-edt", name: "EDT" } });
        const size50 = await prisma.finishGoodSize.upsert({ where: { size: 9750 }, create: { size: 9750 }, update: {} });
        const size100 = await prisma.finishGoodSize.upsert({ where: { size: 9751 }, create: { size: 9751 }, update: {} });
        const specs = [
            { suffix: "FILTER-A", category: edp.id, size: size50.id, gender: "WOMEN" as const },
            { suffix: "FILTER-B", category: edp.id, size: size100.id, gender: "MEN" as const },
            { suffix: "FILTER-C", category: edt.id, size: size50.id, gender: "WOMEN" as const },
        ];
        for (const spec of specs) {
            const fg = await seedFgWithHistory(spec.suffix);
            await prisma.finishGood.update({ where: { id: fg.id }, data: { category_id: spec.category, size_id: spec.size, gender: spec.gender } });
        }
        const codes = async (filters: string) => {
            const res = await app.request(`/api/app/forecast?search=${FG_PREFIX}FILTER-&start_month=1&start_year=2026&horizon=1&sortBy=code&sortOrder=asc${filters}`, { headers: auth(readToken) });
            expect(res.status).toBe(200);
            const body = await res.json();
            return (body.data.items as Array<{ fg_code: string }>).map((item) => item.fg_code.replace(FG_PREFIX, ""));
        };
        expect(await codes("")).toEqual(["FILTER-A", "FILTER-B", "FILTER-C"]);
        expect(await codes("&category_slug=fc-route-filter-edp")).toEqual(["FILTER-A", "FILTER-B"]);
        expect(await codes("&size=9750")).toEqual(["FILTER-A", "FILTER-C"]);
        expect(await codes("&gender=WOMEN")).toEqual(["FILTER-A", "FILTER-C"]);
        expect(await codes("&category_slug=fc-route-filter-edp&size=9750&gender=WOMEN")).toEqual(["FILTER-A"]);
        expect(await codes("&category_slug=fc-route-filter-none")).toEqual([]);
        expect((await app.request(`/api/app/forecast?gender=KIDS&start_month=1&start_year=2026`, { headers: auth(readToken) })).status).toBe(422);

        const report = await app.request("/api/app/forecast/report/csv", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ scope: "ALL", columns: ["fg_code"], query: { search: `${FG_PREFIX}FILTER-`, start_month: 1, start_year: 2026, horizon: 1, gender: "MEN" } }),
        });
        expect(report.status).toBe(200);
        const csv = await report.text();
        expect(csv).toContain(`${FG_PREFIX}FILTER-B`);
        expect(csv).not.toContain(`${FG_PREFIX}FILTER-A`);
        expect(csv).not.toContain(`${FG_PREFIX}FILTER-C`);
        await prisma.finishGoodSize.deleteMany({ where: { size: { in: [9750, 9751] } } });
    });
});
