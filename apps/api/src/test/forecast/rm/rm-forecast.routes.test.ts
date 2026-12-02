import { FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import { Prisma } from "@prisma/client";
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    QueryForecastRmSchema,
    ResponseForecastRmSchema,
    ResponseForecastRmRunEnqueueSchema,
    ForecastRmWorkOrderQuerySchema,
    ResponseForecastRmWorkOrderListItemSchema,
    QueryForecastRmOpenPoSchema,
    ResponseForecastRmOpenPoSchema,
    ResponseForecastRmCountSchema,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { z } from "zod";
import { UnrecoverableError, Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { processForecastRmRunJob } from "../../../modules/application/forecast/rm/run/queue/run.worker.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { GLOBAL_FORECAST_RM_RUN_LOCK_KEY, getForecastRmRunQueue } from "../../../modules/application/forecast/rm/run/queue/run.queue.js";
import { redisClient } from "../../../config/redis.js";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { seedRmModelSafety } from "./rm-model-safety.fixture.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let unfinalizeToken: string;
let workOrderWriteToken: string;

const ROUTE_ACTOR_EMAIL = "forecast-rm-route@test.local";
const RM_PREFIX = "FC-RM-ROUTE-";
const FG_PREFIX = "FC-RM-ROUTE-FG-";
const CH_PREFIX = "FC_RM_ROUTE_";
const SUPPLIER_PREFIX = "FC-RMS-";
const PO_PREFIX = "fc-rm-route-po-";
const RECIPE_SIZE = 88801;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const ForecastRmListEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        items: ResponseForecastRmSchema.array(),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().positive(),
        query: QueryForecastRmSchema,
    }),
});

const endpointAuthCases = [
    { name: "run", path: "/api/app/forecast/rm/run", method: "POST" as const, body: { start_month: 1, start_year: 2026 }, deniedToken: () => readToken },
    { name: "list", path: "/api/app/forecast/rm", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "detail", path: "/api/app/forecast/rm/kain-katun-route?month=1&year=2026", method: "GET" as const, deniedToken: () => runToken },
    { name: "manual update", path: "/api/app/forecast/rm/manual-update", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, additional_ratio: 5 }, deniedToken: () => readToken },
    { name: "safety ratio", path: "/api/app/forecast/rm/safety-ratio", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, add_ss_ratio: 5 }, deniedToken: () => readToken },
    { name: "finalize", path: "/api/app/forecast/rm/finalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "unfinalize", path: "/api/app/forecast/rm/unfinalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => finalizeToken },
    { name: "delete period", path: "/api/app/forecast/rm/period?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "reset RM", path: "/api/app/forecast/rm/reset/kain-katun-route?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "bulk reset", path: "/api/app/forecast/rm/bulk-reset", method: "PATCH" as const, body: { rm_slugs: ["kain-katun-route"], month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "total need horizon", path: "/api/app/forecast/rm/total-need-horizon", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", total_need_horizon: 3 }, deniedToken: () => readToken },
    { name: "safety percentage", path: "/api/app/forecast/rm/safety-percentage", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", safety_percentage: 25 }, deniedToken: () => readToken },
    { name: "save workorder", path: "/api/app/forecast/rm/workorder", method: "PUT" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, work_order_quantity: 1250 }, deniedToken: () => readToken },
    { name: "reset workorder", path: "/api/app/forecast/rm/workorder/kain-katun-route?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "work order history", path: "/api/app/forecast/rm/workorder/kain-katun-route/history?month=1&year=2026", method: "GET" as const, deniedToken: () => runToken },
    { name: "work orders", path: "/api/app/forecast/rm/workorders?status=APPROVED&page=1&take=25", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "open po drill-down", path: "/api/app/forecast/rm/kain-katun-route/open-po?month=1&year=2026", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "planning horizon", path: "/api/app/forecast/rm/planning/horizon", method: "PATCH" as const, body: { rm_slugs: ["kain-katun-route"], total_need_horizon: 3 }, deniedToken: () => readToken },
    { name: "planning override", path: "/api/app/forecast/rm/planning/override", method: "PUT" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, quantity: 5 }, deniedToken: () => readToken },
    { name: "planning override reset", path: "/api/app/forecast/rm/planning/override/kain-katun-route?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
    { name: "planning visibility", path: "/api/app/forecast/rm/planning/visibility", method: "PATCH" as const, body: { rm_slugs: ["kain-katun-route"], month: 1, year: 2026, hidden: true }, deniedToken: () => readToken },
    { name: "planning report", path: "/api/app/forecast/rm/planning/report", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "export", path: "/api/app/forecast/rm/export?start_month=10&start_year=2026", method: "GET" as const, deniedToken: () => noPermToken },
    { name: "report csv", path: "/api/app/forecast/rm/report/csv", method: "POST" as const, body: { scope: "ALL", query: { start_month: 10, start_year: 2026 }, columns: ["rm_code"] }, deniedToken: () => noPermToken },
    { name: "report print", path: "/api/app/forecast/rm/report/print", method: "POST" as const, body: { scope: "ALL", query: { start_month: 10, start_year: 2026 }, columns: ["rm_code"] }, deniedToken: () => noPermToken },
] as const;

async function cleanupRouteFixtures() {
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    const runJobs = await getForecastRmRunQueue().getJobs(["waiting", "active", "completed", "failed", "delayed"]);
    await Promise.all(runJobs.map((job) => job.remove().catch(() => undefined)));
    await prisma.loggingActivity.deleteMany({ where: { email: ROUTE_ACTOR_EMAIL } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: PO_PREFIX } } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: PO_PREFIX } } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: PO_PREFIX } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: PO_PREFIX } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.supplierMaterial.deleteMany({ where: { supplier: { code: { startsWith: SUPPLIER_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: RECIPE_SIZE } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: SUPPLIER_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

async function restoreRouteForecastSetting() {
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, use_lead_time: false, updated_by: null },
        update: {
            use_lead_time: false,
            safety_window_months: 4,
            sales_history_months: 3,
            fg_forecast_active: true,
            updated_by: null,
        },
    });
}

// FG-active mode lists only RMs on an active FG BOM; fixtures without one need RM_ENGINE mode.
async function useRmEngineMode() {
    await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false } });
}

beforeEach(async () => {
    await cleanupRouteFixtures();
    await restoreRouteForecastSetting();
});

afterEach(async () => {
    await cleanupRouteFixtures();
    await restoreRouteForecastSetting();
});

// T06: the settings singleton outlives this file. The file restores the row saved here after its tests.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    forecastSettingBefore = await snapshotForecastSetting();
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ROUTE_ACTOR_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:run"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:adjust"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    finalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:finalize"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    unfinalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:unfinalize"], is_system: false, email: ROUTE_ACTOR_EMAIL });
    workOrderWriteToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:workorder-write"], is_system: false, email: ROUTE_ACTOR_EMAIL });
});

afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});

async function seedRmWithHistory(suffix: string) {
    const supplier = await prisma.supplier.create({ data: { code: `${SUPPLIER_PREFIX}${suffix}`, name: `Supplier RT ${suffix}`, slug: `${SUPPLIER_PREFIX}${suffix}`.toLowerCase(), country: "Indonesia" } });
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: "kain-katun-route", name: `Forecast RM RT ${suffix}`, is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
    });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 10000, lead_time: 14, min_buy: 25, is_preferred: true } });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}${suffix}`, name: `RT ${suffix}`, created_by: ROUTE_ACTOR_EMAIL } });
    for (let m = 1; m <= 12; m++) {
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ROUTE_ACTOR_EMAIL } });
    }
    return rm;
}

async function seedOthersRm(suffix: string) {
    const rm = await prisma.rawMaterial.create({
        data: {
            barcode: `${RM_PREFIX}OTH-${suffix}`,
            slug: `box-kemasan-${suffix.toLowerCase()}`,
            name: `Box Kemasan ${suffix}`,
            is_others: true,
            updated_by: ROUTE_ACTOR_EMAIL,
        },
    });
    const channel = await prisma.issuanceChannel.create({
        data: { code: `${CH_PREFIX}OTH${suffix}`, name: `OTH ${suffix}`, created_by: ROUTE_ACTOR_EMAIL },
    });
    for (const period of [
        { year: 2025, month: 11 },
        { year: 2025, month: 12 },
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
    ]) {
        await prisma.rMIssuance.create({
            data: {
                rm_id: rm.id,
                channel_id: channel.id,
                year: period.year,
                month: period.month,
                qty: 100,
                created_by: ROUTE_ACTOR_EMAIL,
            },
        });
    }
    return rm;
}

async function seedRecipeLinkedRm(suffix: string, opts: {
    useSizeCalc?: boolean;
    fgDeleted?: boolean;
    fgIsOthers?: boolean;
    fgStatus?: "ACTIVE" | "PENDING";
    quantity?: number;
    seedOwnRmIssuance?: boolean;
} = {}) {
    const rm = await prisma.rawMaterial.create({
        data: { barcode: `${RM_PREFIX}${suffix}`, slug: `recipe-test-rm-${suffix}`, name: `Recipe RM ${suffix}`, is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
    });
    const size = opts.useSizeCalc
        ? await prisma.finishGoodSize.upsert({ where: { size: RECIPE_SIZE }, create: { size: RECIPE_SIZE }, update: {} })
        : null;
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Recipe RT FG ${suffix}`,
            status: opts.fgStatus ?? "ACTIVE",
            deleted_at: opts.fgDeleted ? new Date() : null,
            is_others: opts.fgIsOthers ?? false,
            size_id: size?.id ?? null,
            updated_by: ROUTE_ACTOR_EMAIL,
        },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ROUTE_ACTOR_EMAIL } });
    await prisma.fGRecipeItem.create({
        data: { fg_id: fg.id, rm_id: rm.id, quantity: opts.quantity ?? 2, use_size_calc: opts.useSizeCalc ?? false },
    });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}${suffix}`, name: `RT ${suffix}`, created_by: ROUTE_ACTOR_EMAIL } });
    for (let m = 1; m <= 12; m++) {
        await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: m, qty: 200 + m, created_by: ROUTE_ACTOR_EMAIL } });
    }
    if (opts.seedOwnRmIssuance) {
        for (let m = 1; m <= 12; m++) {
            await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ROUTE_ACTOR_EMAIL } });
        }
    }
    return { rm, fg };
}

function findRow(items: unknown[], rmSlug: string): ResponseForecastRmDTO | undefined {
    return (items as ResponseForecastRmDTO[]).find((i) => i.rm_slug === rmSlug);
}

describe("forecast RM route authentication and authorization matrix", () => {
    for (const endpoint of endpointAuthCases) {
        test(`${endpoint.name}: 401 without a token`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? { "content-type": "application/json" } : undefined,
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(401);
        });

        test(`${endpoint.name}: 403 without its exact permission (is_system: false)`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? json(endpoint.deniedToken()) : auth(endpoint.deniedToken()),
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(403);
        });
    }

    test("system position bypasses permission checks with an empty permission list", async () => {
        const res = await app.request("/api/app/forecast/rm", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });
});

describe("GET /api/app/forecast/rm", () => {
    test("200 for an account holding forecast:rm:read parses canonical list envelope", async () => {
        const res = await app.request("/api/app/forecast/rm", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const parsed = ForecastRmListEnvelopeSchema.safeParse(await res.json());
        expect(parsed.success).toBe(true);
    });

    test("serializes non-zero Open PO quantity from Purchase PO into RM forecast list rows", async () => {
        await useRmEngineMode();
        const suffix = "OPEN-PO";
        const openPoQuantity = 40;
        const rm = await seedRmWithHistory(suffix);
        const supplier = await prisma.supplier.findUnique({
            where: { code: `${SUPPLIER_PREFIX}${suffix}` },
        });
        expect(supplier).not.toBeNull();
        if (!supplier) throw new Error("Open PO route fixture supplier was not seeded");

        await prisma.purchaseOrder.create({
            data: {
                slug: `${PO_PREFIX}${suffix}`,
                po_number: "PO-FRM-OPEN-PO",
                supplier_id: supplier.id,
                source: "MANUAL",
                status: "ORDERED",
                currency: "IDR",
                exchange_rate: 1,
                po_date: new Date("2026-01-02T00:00:00.000Z"),
                total_amount: openPoQuantity * 1000,
                total_amount_idr: openPoQuantity * 1000,
                supplier_payable_amount: openPoQuantity * 1000,
                supplier_payable_amount_idr: openPoQuantity * 1000,
                created_by: ROUTE_ACTOR_EMAIL,
                updated_by: ROUTE_ACTOR_EMAIL,
                items: {
                    create: [{
                        slug: `${PO_PREFIX}${suffix}-ITEM`,
                        rm_id: rm.id,
                        rm_code_snapshot: rm.barcode,
                        rm_name_snapshot: rm.name,
                        ordered_qty: openPoQuantity,
                        manual_qty: openPoQuantity,
                        unit_price: 1000,
                    }],
                },
            },
        });

        const res = await app.request(
            `/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row).toBeDefined();
        if (!row) throw new Error("Open PO route fixture row was not returned");
        const parsed = ResponseForecastRmSchema.safeParse(row);

        expect(parsed.success).toBe(true);
        if (!parsed.success) throw new Error("Open PO route response failed shared schema parse");
        expect(parsed.data.open_po_quantity).toBeGreaterThan(0);
        expect(parsed.data.open_po_quantity).toBe(openPoQuantity);
        expect(parsed.data.available_stock).toBe(
            parsed.data.net_stock + parsed.data.open_po_quantity,
        );
        expect(parsed.data.recommendation_quantity).toBe(
            Math.max(0, parsed.data.total_need - parsed.data.available_stock),
        );
    });
});

describe("GET /api/app/forecast/rm — BOM bound on the RM safety (rm-model-safety BR11, AC18 b)", () => {
    const BOM_BOUND_MESSAGE = "Hasil perhitungan BOM melebihi batas angka yang didukung";
    const RM_CODE = `${RM_PREFIX}BR11`;
    const nov = new Date(Date.UTC(2026, 10, 1));

    // AC18 b: Base 1,000, % sistem 35, % manual 999.99, Final 1, recipe 999,999,999,999. S = 10,349.9, safety line
    // 10,350 (inside the bound), RM safety 10,350 × 999,999,999,999 = 10,349,999,999,989,650 > MAX_SAFE_INTEGER.
    // M1 read 0 and no later rows, so the RM safety is the only value above the bound.
    async function seedOverflowSafety() {
        const rm = await prisma.rawMaterial.create({
            data: { barcode: RM_CODE, slug: "rm-model-safety-br11-route", name: "Forecast RM BR11", is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
        });
        const fg = await prisma.finishGood.create({
            data: { code: `${FG_PREFIX}BR11`, slug: `${FG_PREFIX}BR11`.toLowerCase(), name: "Forecast RM BR11 FG", status: "ACTIVE", is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
        });
        await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ROUTE_ACTOR_EMAIL } });
        await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal("999999999999"), use_size_calc: false } });
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 11, year: 2026, base_forecast: 1000, final_forecast: 1,
                model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT", forecast_for: nov, generated_in: nov,
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: 0, z_value_used: 1.65,
                safety_stock_quantity: 1, safety_stock_ratio: 35, additional_ratio: new Prisma.Decimal("999.99"),
            },
        });
        return rm;
    }

    test("GET /forecast/rm answers 400 with the BOM bound message", async () => {
        await seedOverflowSafety();

        const res = await app.request(
            `/api/app/forecast/rm?start_month=11&start_year=2026&horizon=4&search=${encodeURIComponent(RM_CODE)}`,
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ success: false, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE });
    });

    test("GET /forecast/rm/:rm_slug answers 400 with the BOM bound message", async () => {
        const rm = await seedOverflowSafety();

        const res = await app.request(`/api/app/forecast/rm/${rm.slug}?month=11&year=2026&horizon=4`, { headers: auth(readToken) });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ success: false, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE });
    });
});

// rm-model-safety (T9): the other Forecast RM readers of the Model safety line. Common data: FG X, period 11/2026,
// M1 row LINEAR_REGRESSION and the first month of its run, Base M1 200, Safety FC 70, % sistem 35, % manual 5,
// Manual Ratio 10, stored Final M1 300, M2 90, M3 95, M4 95, FG opening stock 0. RM R uses 2 per FG X; Stok fisik of
// RM R 1,000. RM S (AC19 a) uses 2 per FG S: a Model M1 row with Final 250 and no fg_safety_stocks row, so S = 0 and
// its need 500 is the same before and after T6. "Before T6" names the value before commit 8f48a95c6.
describe("Forecast RM readers of the Model safety line (rm-model-safety AC1, AC2, AC19 a)", () => {
    const NOV_QUERY = "start_month=11&start_year=2026&horizon=4";
    const RM_R = `${RM_PREFIX}MS-R`;
    const RM_S = `${RM_PREFIX}MS-S`;

    const fixture = { rmPrefix: RM_PREFIX, fgPrefix: FG_PREFIX, actor: ROUTE_ACTOR_EMAIL };
    const seedCommon = () => seedRmModelSafety(fixture, "R");
    const seedRmS = () => seedRmModelSafety(fixture, "S");
    const reportBody = (columns: string[]) => JSON.stringify({ scope: "ALL", query: { start_month: 11, start_year: 2026, horizon: 4, search: RM_R }, columns });

    test("AC19 a: GET /forecast/rm/:rm_slug gives RM R need 440, 180, 190, 190, Safety Stock 160, Net Stock 840, need_produce 440 (before T6: 600, 180, 190, 190, 0, 1,000, 600)", async () => {
        const rm = await seedCommon();

        const res = await app.request(`/api/app/forecast/rm/${rm.slug}?month=11&year=2026&horizon=4`, { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const row = ResponseForecastRmSchema.parse((await res.json()).data);
        expect(row.planning?.monthly.map((month) => month.source_need)).toEqual([440, 180, 190, 190]);
        expect(row.planning?.safety_stock).toBe(160);
        expect(row).toMatchObject({ net_stock: 840, current_stock: 1000, total_demand: 1160, need_produce: 440 });
    });

    test("AC19 a: the planning report returns RM R's Model need, Safety Stock, and Net Stock (before T6: M1 need 600, Safety Stock 0, Net Stock 1,000)", async () => {
        const rm = await seedCommon();

        const res = await app.request(
            `/api/app/forecast/rm/planning/report?${NOV_QUERY}&search=${encodeURIComponent(RM_R)}`,
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(200);
        const { status, data } = await res.json();
        expect(status).toBe("success");
        const rows = ResponseForecastRmSchema.array().parse(data);
        expect(rows).toHaveLength(1);
        const row = rows[0]!;
        expect(row.rm_slug).toBe(rm.slug);
        expect(row.planning?.source).toBe("FG_BOM");
        expect(row.planning?.monthly.map((month) => month.source_need)).toEqual([440, 180, 190, 190]);
        expect(row.planning?.safety_stock).toBe(160);
        expect(row).toMatchObject({ net_stock: 840, current_stock: 1000, total_demand: 1160, need_produce: 440 });
    });

    test("AC19 a: GET /forecast/rm with sortBy=need_produce and sortOrder=desc lists RM S (500) before RM R (440) (before T6: RM R 600 came first)", async () => {
        await seedCommon();
        await seedRmS();

        const res = await app.request(
            `/api/app/forecast/rm?${NOV_QUERY}&search=${encodeURIComponent(`${RM_PREFIX}MS-`)}&sortBy=need_produce&sortOrder=desc`,
            { headers: auth(readToken) },
        );

        expect(res.status).toBe(200);
        const body = ForecastRmListEnvelopeSchema.parse(await res.json());
        expect(body.data.items.map((row) => [row.rm_code, row.need_produce])).toEqual([[RM_S, 500], [RM_R, 440]]);
    });

    test("POST /forecast/rm/report/csv gives RM R Safety Stock 160 and Net Stock 840 (before T6: 0 and 1,000)", async () => {
        await seedCommon();

        const res = await app.request("/api/app/forecast/rm/report/csv", { method: "POST", headers: json(readToken), body: reportBody(["rm_code", "safety_stock", "net_stock"]) });

        expect(res.status).toBe(200);
        // Response.text() drops the UTF-8 BOM.
        expect((await res.text()).split("\r\n")).toEqual(["Kode RM,Safety Stock,Net Stock", `${RM_R},160,840`, ""]);
    });

    test("POST /forecast/rm/report/print gives RM R Safety Stock 160 and Net Stock 840 (before T6: 0 and 1,000)", async () => {
        await seedCommon();

        const res = await app.request("/api/app/forecast/rm/report/print", { method: "POST", headers: json(readToken), body: reportBody(["rm_code", "safety_stock", "net_stock"]) });

        expect(res.status).toBe(200);
        const data = (await res.json()).data;
        expect(data.columns).toEqual([{ key: "rm_code", label: "Kode RM" }, { key: "safety_stock", label: "Safety Stock" }, { key: "net_stock", label: "Net Stock" }]);
        expect(data.rows).toEqual([{ rm_code: RM_R, safety_stock: 160, net_stock: 840 }]);
    });

    test("legacy GET /forecast/rm/export default mode: FINAL_FORECAST M1 440, NEED_PURCHASE −560, RECOMMENDATION_QUANTITY 160 (before T6: 600, −400, 160)", async () => {
        await seedCommon();

        const res = await app.request(`/api/app/forecast/rm/export?${NOV_QUERY}&search=${encodeURIComponent(RM_R)}`, { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const [header, ...lines] = (await res.text()).trimEnd().split("\r\n").map((line) => line.split(","));
        const column = (name: string) => header!.indexOf(name);
        expect(lines.map((line) => [line[column("MONTH")], line[column("FINAL_FORECAST")], line[column("NEED_PURCHASE")], line[column("RECOMMENDATION_QUANTITY")]])).toEqual([
            ["11", "440", "-560", "160"],
            ["12", "180", "-560", "160"],
            ["1", "190", "-560", "160"],
            ["2", "190", "-560", "160"],
        ]);
    });
});

describe("GET /api/app/forecast/rm/workorders list window (F1, AB1)", () => {
    // The route validates with status 400; the code stays VALIDATION_ERROR.
    test("page 401 without take (window 10025) is rejected on page; page 400 passes", async () => {
        const res = await app.request("/api/app/forecast/rm/workorders?page=401", { headers: auth(readToken) });
        expect(res.status).toBe(400);
        const body = (await res.json()) as { success: boolean; code: string; details: Array<{ path: Array<string | number>; message: string }> };
        expect(body.success).toBe(false);
        expect(body.code).toBe("VALIDATION_ERROR");
        expect(body.details[0]?.path).toEqual(["page"]);
        expect(body.details[0]?.message).toBe("Halaman melebihi batas data");
        expect((await app.request("/api/app/forecast/rm/workorders?page=400", { headers: auth(readToken) })).status).toBe(200);
        expect((await app.request("/api/app/forecast/rm/workorders?page=99999999&take=100", { headers: auth(readToken) })).status).toBe(400);
    });
});

describe("GET /api/app/forecast/rm — RM notes (rm-notes AC1, H06)", () => {
    const list = (query: string) => app.request(`/api/app/forecast/rm?${query}&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });

    test("AC1: the note of the read month shows on Master RM and on its Recommendation group, not on another month", async () => {
        await useRmEngineMode();
        // A Recommendation group lists only RM in the BOM of an eligible FG (rm-planning.scope.shared.ts:248).
        const { rm } = await seedRecipeLinkedRm("NOTE", { seedOwnRmIssuance: true });
        await prisma.rmPlanningNote.create({
            data: { rm_id: rm.id, month: 11, year: 2026, note: "Order maju", created_by: ROUTE_ACTOR_EMAIL, updated_by: ROUTE_ACTOR_EMAIL },
        });

        const master = findRow((await (await list("start_month=11&start_year=2026")).json()).data.items, rm.slug);
        const october = findRow((await (await list("start_month=10&start_year=2026")).json()).data.items, rm.slug);
        const grouped: (ResponseForecastRmDTO | undefined)[] = [];
        for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]) {
            const res = await list(`start_month=11&start_year=2026&group=${group}&visibility=ALL`);
            expect(res.status).toBe(200);
            grouped.push(findRow((await res.json()).data.items, rm.slug));
        }

        expect(ResponseForecastRmSchema.safeParse(master).success).toBe(true);
        expect(master?.note).toMatchObject({ text: "Order maju", version: 1, updated_by: ROUTE_ACTOR_EMAIL });
        expect(october?.note).toBeNull();
        const inGroup = grouped.filter((row) => row !== undefined);
        expect(inGroup).toHaveLength(1);
        expect(inGroup[0]?.note?.text).toBe("Order maju");
    });

    test("a row without a note returns note: null", async () => {
        await useRmEngineMode();
        const rm = await seedRmWithHistory("NO-NOTE");

        const row = findRow((await (await list("start_month=11&start_year=2026")).json()).data.items, rm.slug);

        expect(row).toBeDefined();
        expect(row?.note).toBeNull();
    });
});

describe("GET /api/app/forecast/rm/:rm_slug/open-po", () => {
    test("200 with a canonical paginated envelope and no price fields", async () => {
        const suffix = "OPODRIL";
        const rm = await seedRmWithHistory(suffix);
        const supplier = await prisma.supplier.findUnique({
            where: { code: `${SUPPLIER_PREFIX}${suffix}` },
        });
        if (!supplier) throw new Error("Open PO drill-down fixture supplier was not seeded");

        await prisma.purchaseOrder.create({
            data: {
                slug: `${PO_PREFIX}${suffix}`,
                po_number: "PO-FRM-DRILL",
                supplier_id: supplier.id,
                source: "MANUAL",
                status: "ORDERED",
                currency: "IDR",
                exchange_rate: 1,
                po_date: new Date("2026-01-02T00:00:00.000Z"),
                total_amount: 40_000,
                total_amount_idr: 40_000,
                supplier_payable_amount: 40_000,
                supplier_payable_amount_idr: 40_000,
                created_by: ROUTE_ACTOR_EMAIL,
                updated_by: ROUTE_ACTOR_EMAIL,
                items: {
                    create: [{
                        slug: `${PO_PREFIX}${suffix}-ITEM`,
                        rm_id: rm.id,
                        rm_code_snapshot: rm.barcode,
                        rm_name_snapshot: rm.name,
                        rm_uom_snapshot: "KG",
                        ordered_qty: 40,
                        cancelled_qty: 0,
                        manual_qty: 40,
                        unit_price: 1000,
                    }],
                },
            },
        });

        const res = await app.request(
            `/api/app/forecast/rm/${rm.slug}/open-po?month=1&year=2026&page=1&take=25`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);

        const body = await res.json();
        expect(body.data.total).toBe(1);
        expect(body.data.page).toBe(1);
        expect(ResponseForecastRmOpenPoSchema.array().safeParse(body.data.items).success).toBe(true);
        expect(QueryForecastRmOpenPoSchema.safeParse(body.data.query).success).toBe(true);

        const serialized = JSON.stringify(body.data.items);
        expect(serialized).not.toContain("unit_price");
        expect(serialized).not.toContain("total_amount");
        expect(serialized).not.toContain("currency");
    });

    test("400 when month or year is missing", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/kain-katun-route/open-po?month=1",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(400);
    });

    test("404 for an unknown RM slug — the route is not swallowed by GET /:rm_slug", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/rm-yang-tidak-ada/open-po?month=1&year=2026",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(404);
    });
});

describe("POST /api/app/forecast/rm/run", () => {
    test("202 enqueues a job and the status endpoint reflects completion", async () => {
        await seedRmWithHistory("RUN-A");
        const enqueueRes = await app.request("/api/app/forecast/rm/run", {
            method: "POST",
            headers: json(runToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 1 }),
        });
        expect(enqueueRes.status).toBe(202);
        const enqueueBody = await enqueueRes.json();
        const enqueueParsed = z.object({ status: z.literal("success"), data: ResponseForecastRmRunEnqueueSchema }).safeParse(enqueueBody);
        expect(enqueueParsed.success).toBe(true);
    });

    // BE-SEC-05 (S02): the enqueue writes its own activity row, not only the worker row at completion.
    test("202 writes one activity row for the enqueue (BE-SEC-05)", async () => {
        const countEnqueueLogs = () => prisma.loggingActivity.count({ where: { description: { contains: "Forecast RM Run Enqueue" } } });
        const before = await countEnqueueLogs();
        const res = await app.request("/api/app/forecast/rm/run", {
            method: "POST",
            headers: json(runToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 1 }),
        });
        expect(res.status).toBe(202);
        expect(await countEnqueueLogs()).toBe(before + 1);
    });

    // BR15, AC43: an Others RM is edited by hand only; a targeted run of it ends like a missing RM.
    test("a targeted run of an Others RM ends failed and writes no row; its manual edit still succeeds (AC43, BR15)", async () => {
        await useRmEngineMode();
        const rm = await seedOthersRm("AC43");
        const channel = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: `${CH_PREFIX}OTHAC43` } });
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: channel.id, year: 2026, month: 10, qty: 40, created_by: ROUTE_ACTOR_EMAIL },
        });

        const enqueueRes = await app.request("/api/app/forecast/rm/run", {
            method: "POST",
            headers: json(runToken),
            body: JSON.stringify({ rm_slug: rm.slug, start_month: 11, start_year: 2026, horizon: 1 }),
        });
        expect(enqueueRes.status).toBe(202);
        const { jobId } = (await enqueueRes.json()).data as { jobId: string };

        // UnrecoverableError makes BullMQ fail the job at once, without the retry backoff.
        const worker = new Worker(
            QUEUES.RM_FORECAST_RUN,
            async (job) => {
                try {
                    return await processForecastRmRunJob(job);
                } catch (error) {
                    throw new UnrecoverableError(error instanceof Error ? error.message : String(error));
                }
            },
            { connection: bullConnection, concurrency: 1 },
        );
        await worker.waitUntilReady();
        const job = await getForecastRmRunQueue().getJob(jobId);
        for (let attempt = 0; attempt < 200 && (await job?.getState()) !== "failed"; attempt++) {
            await Bun.sleep(25);
        }
        await worker.close();

        const statusRes = await app.request(`/api/app/forecast/rm/run/${jobId}`, { headers: auth(runToken) });
        expect(statusRes.status).toBe(200);
        expect((await statusRes.json()).data.state).toBe("failed");
        const failedJob = await getForecastRmRunQueue().getJob(jobId);
        expect(failedJob?.failedReason).toContain("RM tidak ditemukan / tidak aktif");
        expect(await prisma.rMForecast.count({ where: { rm_id: rm.id } })).toBe(0);

        const edit = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 11, year: 2026, final_forecast: 250 }),
        });
        expect(edit.status).toBe(200);
        const edited = await prisma.rMForecast.findFirst({ where: { rm_id: rm.id, month: 11, year: 2026 } });
        expect(edited).toMatchObject({ status: "ADJUSTED" });
        expect(Number(edited?.base_forecast)).toBe(250);
    });

    test("422 when the run period passes year 2100 (FORECAST_PERIOD_RANGE_ERROR), like the FG run", async () => {
        const res = await app.request("/api/app/forecast/rm/run", {
            method: "POST",
            headers: json(runToken),
            body: JSON.stringify({ start_month: 12, start_year: 2100, horizon: 12 }),
        });
        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain(FORECAST_PERIOD_RANGE_ERROR);
    });
});

describe("PATCH /api/app/forecast/rm/finalize", () => {
    test("403 without forecast:rm:finalize even when the caller holds forecast:rm:adjust", async () => {
        const res = await app.request("/api/app/forecast/rm/finalize", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        expect(res.status).toBe(403);
    });

    test("200 with forecast:rm:finalize", async () => {
        const res = await app.request("/api/app/forecast/rm/finalize", {
            method: "PATCH",
            headers: json(finalizeToken),
            body: JSON.stringify({ month: 1, year: 2026 }),
        });
        expect(res.status).toBe(200);
    });
});

describe("PATCH /api/app/forecast/rm/unfinalize", () => {
    const row = (rmId: string, adjusted: boolean, month = 9) => ({
        rm_id: rmId, month, year: 2026, status: "FINALIZED" as const, base_forecast: 10, final_forecast: 10,
        adjusted_at: adjusted ? new Date("2026-08-15T00:00:00.000Z") : null,
        forecast_for: new Date(`2026-${String(month).padStart(2, "0")}-01T00:00:00.000Z`),
        generated_in: new Date("2026-08-01T00:00:00.000Z"),
    });

    test("concurrent reopening restores DRAFT once and subsequent calls are no-ops", async () => {
        const rm = await seedRmWithHistory("UF-RACE");
        await prisma.rMForecast.create({ data: row(rm.id, false) });
        const reopen = () => app.request("/api/app/forecast/rm/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken), body: JSON.stringify({ month: 9, year: 2026 }),
        });
        const responses = await Promise.all([reopen(), reopen()]);
        const counts: number[] = [];
        for (const response of responses) {
            expect(response.status).toBe(200);
            const payload = z.object({ status: z.literal("success"), data: ResponseForecastRmCountSchema }).parse(await response.json());
            counts.push(payload.data.count);
        }
        expect(counts.sort()).toEqual([0, 1]);
        expect((await prisma.rMForecast.findUniqueOrThrow({ where: { rm_id_month_year: { rm_id: rm.id, month: 9, year: 2026 } } })).status).toBe("DRAFT");
        const repeated = await reopen();
        expect(repeated.status).toBe(200);
        expect(z.object({ data: ResponseForecastRmCountSchema }).parse(await repeated.json()).data.count).toBe(0);
    });

    test("restores FINALIZED RM rows of the period and accepts manual edits again", async () => {
        const rm = await seedRmWithHistory("UNFIN");
        await prisma.rMForecast.createMany({ data: [row(rm.id, true), row(rm.id, false, 10)] });

        const blocked = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 9, year: 2026, final_forecast: 50 }),
        });
        expect(blocked.status).toBe(409);

        const res = await app.request("/api/app/forecast/rm/unfinalize", {
            method: "PATCH", headers: json(unfinalizeToken), body: JSON.stringify({ month: 9, year: 2026 }),
        });
        expect(res.status).toBe(200);
        const parsed = z.object({ status: z.literal("success"), data: ResponseForecastRmCountSchema }).parse(await res.json());
        expect(parsed.data.count).toBe(1);
        expect((await prisma.rMForecast.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: rm.id, month: 9, year: 2026 } },
        })).status).toBe("ADJUSTED");
        expect((await prisma.rMForecast.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: rm.id, month: 10, year: 2026 } },
        })).status).toBe("FINALIZED");

        const edited = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 9, year: 2026, final_forecast: 50 }),
        });
        expect(edited.status).toBe(200);
        expect(await prisma.loggingActivity.count({
            where: { email: ROUTE_ACTOR_EMAIL, description: { contains: "Forecast RM Unfinalize:" } },
        })).toBe(1);
    });

    test("403 for a caller holding forecast:rm:finalize and forecast:rm:adjust but not forecast:rm:unfinalize", async () => {
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:finalize", "forecast:rm:adjust"], is_system: false, email: ROUTE_ACTOR_EMAIL });
        const res = await app.request("/api/app/forecast/rm/unfinalize", {
            method: "PATCH", headers: json(token), body: JSON.stringify({ month: 9, year: 2026 }),
        });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/forecast/rm — BOM-based sales history and safety avg", () => {
    test("explodes FG ACT history through the recipe for the Riwayat Pemakaian column", async () => {
        const { rm } = await seedRecipeLinkedRm("BOM-A", { quantity: 2 });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        // FG issuance 2025: qty 200 + month → month 12 = 212, month 11 = 211,
        // month 10 = 210; recipe qty 2 → RM BOM sales 424 / 422 / 420.
        expect(row?.sales_history.at(-3)!.actual_sales).toBeCloseTo(420, 5);
        expect(row?.sales_history.at(-2)!.actual_sales).toBeCloseTo(422, 5);
        expect(row?.sales_history.at(-1)!.actual_sales).toBeCloseTo(424, 5);
    });

    test("applies the use_size_calc multiplier (fg.size.size) in the BOM sales", async () => {
        const { rm } = await seedRecipeLinkedRm("BOM-SIZE", { quantity: 1, useSizeCalc: true });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.sales_history.at(-1)!.actual_sales).toBeCloseTo(212 * RECIPE_SIZE, 5);
    });

    test("excludes a deleted FG from the BOM sales", async () => {
        await useRmEngineMode();
        const { rm } = await seedRecipeLinkedRm("BOM-DEL", { fgDeleted: true });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.sales_history.at(-3)!.actual_sales).toBe(0);
    });

    test("includes an is_others FG in the BOM sales", async () => {
        const { rm } = await seedRecipeLinkedRm("BOM-OTH", { fgIsOthers: true });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.sales_history.at(-3)!.actual_sales).toBeCloseTo(420, 5);
        expect(row?.sales_history.at(-2)!.actual_sales).toBeCloseTo(422, 5);
        expect(row?.sales_history.at(-1)!.actual_sales).toBeCloseTo(424, 5);
    });

    test("RM with no recipe linkage has zero BOM sales; its RM Issuance is the usage and the safety average (BR8, BR9)", async () => {
        await useRmEngineMode();
        const rm = await seedRmWithHistory("NORECIPE");
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        // seedRmWithHistory: RM Issuance of 2025-m is 100 + m; 2025-10 is 110.
        expect(row?.sales_history.at(-3)).toMatchObject({ actual_sales: 110, rm_issuance: 110, bom_usage: 0 });
        // Window 2025-09..2025-12 = 109, 110, 111, 112.
        expect(row?.recipe_safety_stock_avg).toBe(110.5);
    });

    test("recipe_safety_stock_avg is the BOM average over the default 4-month window, independent of the RM's own RMIssuance", async () => {
        const { rm } = await seedRecipeLinkedRm("SS-BOM", { quantity: 3, seedOwnRmIssuance: true });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        // FG issuance 2025 last 4 months: 209+210+211+212 = 842; quantity 3 → 2526 / 4 = 631.5
        expect(row?.recipe_safety_stock_avg).toBeCloseTo(631.5, 5);
    });

    test("recipe_safety_stock_avg follows the configured safety_window_months setting", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, safety_window_months: 3, updated_by: null },
            update: { safety_window_months: 3, updated_by: null },
        });
        const { rm } = await seedRecipeLinkedRm("SS-WIN", { quantity: 3 });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        // FG issuance 2025 last 3 months: 210+211+212 = 633; quantity 3 → 1899 / 3 = 633
        expect(row?.recipe_safety_stock_avg).toBeCloseTo(633, 5);
    });

    test("Riwayat Pemakaian: the screen read returns 13 months for any sales_history_months setting", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, sales_history_months: 2, updated_by: null },
            update: { sales_history_months: 2, updated_by: null },
        });
        const { rm } = await seedRecipeLinkedRm("SH-WIN", { quantity: 2 });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        // FG issuance 2025 last 2 months: month 11 = 211, month 12 = 212; recipe qty 2 → 422 / 424.
        // The setting is 2, yet the screen gets M−13 to M−1; the web shows the months of the Forecast FG display filter.
        expect(row?.sales_history).toHaveLength(13);
        expect(row?.sales_history[0]).toMatchObject({ month: 12, year: 2024 });
        expect(row?.sales_history.at(-2)).toMatchObject({ month: 11, year: 2025, actual_sales: 422 });
        expect(row?.sales_history.at(-1)).toMatchObject({ month: 12, year: 2025, actual_sales: 424 });

        // A report shows the months of the screen display filter when the request names them, else the setting (2).
        const { reportRows } = await import("../../../modules/application/forecast/rm/rm-forecast.service.js");
        const base = { scope: "SELECTED" as const, selected_ids: [rm.slug], columns: ["rm_name" as const, "sales-history" as const] };
        const shown = await reportRows({ ...base, query: { start_month: 1, start_year: 2026, sales_history_view: 6 } });
        expect(shown.columns.filter((column) => column.key.startsWith("sales-history:")).map((column) => String(column.key))).toEqual(
            ["2025:7", "2025:8", "2025:9", "2025:10", "2025:11", "2025:12"].map((period) => `sales-history:${period}`),
        );
        expect(shown.rows[0]?.["sales-history:2025:12"]).toBe(424);
        const fromSetting = await reportRows({ ...base, query: { start_month: 1, start_year: 2026 } });
        expect(fromSetting.columns.filter((column) => column.key.startsWith("sales-history:"))).toHaveLength(2);
    });

    test("uses lead time and MOQ from the same deterministic preferred supplier row", async () => {
        await useRmEngineMode();
        const rm = await seedRmWithHistory("LTMOQ");
        const secondSupplier = await prisma.supplier.create({
            data: {
                code: `${SUPPLIER_PREFIX}LTMOQ-2`,
                name: "Supplier RT LTMOQ 2",
                slug: `${SUPPLIER_PREFIX}LTMOQ-2`.toLowerCase(),
                country: "Indonesia",
            },
        });
        await prisma.supplierMaterial.create({
            data: {
                supplier_id: secondSupplier.id,
                currency: secondSupplier.currency,
                raw_material_id: rm.id,
                unit_price: 9000,
                lead_time: 3,
                min_buy: 99,
                is_preferred: false,
            },
        });
        const res = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.lead_time).toBe(14);
        expect(row?.moq).toBe(25);
    });
});

describe("Forecast Others RM", () => {
    test("PR #159: lists Others in the main list and in the is_others=true view", async () => {
        // BR11: an Others RM outside every recipe is listed only while FG Forecast is inactive.
        await useRmEngineMode();
        const rm = await seedOthersRm("LIST");
        const regular = await app.request(
            "/api/app/forecast/rm?start_month=3&start_year=2026",
            { headers: auth(readToken) },
        );
        const regularBody = await regular.json();
        expect(findRow(regularBody.data.items, rm.slug)).toBeDefined();

        const others = await app.request(
            "/api/app/forecast/rm?is_others=true&start_month=3&start_year=2026",
            { headers: auth(readToken) },
        );
        const othersBody = await others.json();
        expect(findRow(othersBody.data.items, rm.slug)).toBeDefined();
    });

    test("manual update creates and propagates twelve Others forecast rows", async () => {
        // BE-SEC-04: an Others RM without a recipe is writable only while FG Forecast is inactive.
        await useRmEngineMode();
        const rm = await seedOthersRm("EDIT");
        const res = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026, final_forecast: 250 }),
        });
        expect(res.status).toBe(200);
        const rows = await prisma.rMForecast.findMany({ where: { rm_id: rm.id } });
        expect(rows).toHaveLength(12);
        const anchor = rows.find((row) => row.month === 3 && row.year === 2026);
        expect(anchor).toMatchObject({ status: "ADJUSTED", is_actionable: true });
        expect(Number(anchor?.base_forecast)).toBe(250);
    });

    test("saves safety percentage and computes Others safety stock from direct usage", async () => {
        // Direct usage (RM Issuance) is the usage only while FG Forecast is inactive (BR8, BR11).
        await useRmEngineMode();
        const rm = await seedOthersRm("SAFETY");
        const saved = await app.request("/api/app/forecast/rm/safety-percentage", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, safety_percentage: 25 }),
        });
        expect(saved.status).toBe(200);

        const res = await app.request(
            `/api/app/forecast/rm?is_others=true&search=${encodeURIComponent(rm.name)}&start_month=3&start_year=2026`,
            { headers: auth(readToken) },
        );
        const body = await res.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.sales_history.some((entry) => entry.actual_sales > 0)).toBe(true);
        expect(row?.safety_percentage).toBe(25);
        expect(row?.effective_safety_stock).toBe(25);
    });

    test("exports Others rows as a UTF-8 BOM CSV", async () => {
        // BR11: an Others RM outside every recipe is exported only while FG Forecast is inactive.
        await useRmEngineMode();
        const rm = await seedOthersRm("EXPORT");
        const res = await app.request(
            `/api/app/forecast/rm/export?is_others=true&search=${encodeURIComponent(rm.name)}&start_month=3&start_year=2026`,
            { headers: auth(readToken) },
        );
        const bytes = new Uint8Array(await res.arrayBuffer());
        const csv = new TextDecoder().decode(bytes);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("text/csv");
        expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
        const [rawHeader, exportedRow] = csv.split("\r\n");
        const header = rawHeader?.replace(/^\uFEFF/, "").split(",") ?? [];
        const values = exportedRow?.split(",") ?? [];
        expect(header).toContain("NEED_BUY");
        expect(header).toContain("NEED_PURCHASE");
        expect(values[header.indexOf("NEED_BUY")]).toMatch(/^(true|false)$/);
        expect(Number.isFinite(Number(values[header.indexOf("NEED_PURCHASE")]))).toBe(true);
        const finalForecast = values[header.indexOf("FINAL_FORECAST")];
        const baseForecast = Number(values[header.indexOf("BASE_FORECAST")]);
        const forecast = finalForecast ? Number(finalForecast) : baseForecast;
        const currentStock = Number(values[header.indexOf("CURRENT_STOCK")]);
        expect(Number(values[header.indexOf("NEED_PURCHASE")])).toBe(forecast - currentStock);
        expect(csv).toContain(rm.slug);
    });

    test("keeps the manual update XOR validation for Others", async () => {
        const rm = await seedOthersRm("XOR");
        const both = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026, final_forecast: 250, additional_ratio: 10 }),
        });
        expect(both.status).toBe(422);

        const neither = await app.request("/api/app/forecast/rm/manual-update", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 3, year: 2026 }),
        });
        expect(neither.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/rm/total-need-horizon", () => {
    test("persists total_need_horizon and returns it on the list response", async () => {
        await useRmEngineMode();
        const rm = await seedRmWithHistory("TNHRZN");
        const patchRes = await app.request("/api/app/forecast/rm/total-need-horizon", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, total_need_horizon: 3 }),
        });
        expect(patchRes.status).toBe(200);
        const getRes = await app.request(`/api/app/forecast/rm?start_month=1&start_year=2026&search=${encodeURIComponent(RM_PREFIX)}`, { headers: auth(readToken) });
        const body = await getRes.json();
        const row = findRow(body.data.items, rm.slug);
        expect(row?.total_need_horizon).toBe(3);
    });

    test("rejects a horizon outside 1-12", async () => {
        await seedRmWithHistory("TNHRZN2");
        const res = await app.request("/api/app/forecast/rm/total-need-horizon", {
            method: "PATCH",
            headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: "kain-katun-route", total_need_horizon: 13 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("Forecast RM Workorder", () => {
    test("saves and approves a Work Order; editing returns it to DRAFT until reapproved", async () => {
        const rm = await seedRmWithHistory("WO-A");

        const saveRes = await app.request("/api/app/forecast/rm/workorder", {
            method: "PUT",
            headers: json(workOrderWriteToken),
            body: JSON.stringify({
                rm_slug: rm.slug,
                month: 1,
                year: 2026,
                work_order_quantity: 1250,
                expected_work_order_id: null,
                expected_version: 0,
            }),
        });
        expect(saveRes.status).toBe(200);
        const draft = (await saveRes.json()).data;
        expect(draft).toMatchObject({ status: "DRAFT", quantity: 1250, version: 1 });

        // Approval lives in Purchase Candidates; mirror its effect directly.
        const approved = await prisma.rMWorkOrder.update({
            where: { id: draft.id },
            data: { status: "APPROVED", approved_by: ROUTE_ACTOR_EMAIL, approved_at: new Date(), version: { increment: 1 } },
        });

        const overwriteRes = await app.request("/api/app/forecast/rm/workorder", {
            method: "PUT",
            headers: json(workOrderWriteToken),
            body: JSON.stringify({
                rm_slug: rm.slug,
                month: 1,
                year: 2026,
                work_order_quantity: 1500,
                expected_work_order_id: approved.id,
                expected_version: approved.version,
            }),
        });
        expect(overwriteRes.status).toBe(200);
        const updatedDraft = (await overwriteRes.json()).data;
        expect(updatedDraft).toMatchObject({ status: "DRAFT", quantity: 1500, approved_by: null });

        const workOrderAfterEdit = await prisma.rMWorkOrder.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: rm.id, month: 1, year: 2026 } },
        });
        expect(workOrderAfterEdit.status).toBe("DRAFT");
        expect(workOrderAfterEdit.quantity.toNumber()).toBe(1500);
        expect(workOrderAfterEdit.approved_by).toBeNull();

        const approvedAgain = await prisma.rMWorkOrder.update({
            where: { id: updatedDraft.id },
            data: { status: "APPROVED", approved_by: ROUTE_ACTOR_EMAIL, approved_at: new Date(), version: { increment: 1 } },
        });

        const resetRes = await app.request(
            `/api/app/forecast/rm/workorder/${rm.slug}?month=1&year=2026&work_order_id=${approvedAgain.id}&expected_version=${approvedAgain.version}`,
            { method: "DELETE", headers: auth(workOrderWriteToken) },
        );
        expect(resetRes.status).toBe(200);
        expect((await resetRes.json()).data).toMatchObject({ status: "APPROVED", quantity: 1500 });
    });

    test("approve and correction routes are retired from Forecast RM", async () => {
        const rm = await seedRmWithHistory("WO-B");
        const approveRes = await app.request("/api/app/forecast/rm/workorder/approve", {
            method: "PATCH", headers: json(superToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 1, year: 2026, work_order_id: 1, expected_version: 1 }),
        });
        const correctionRes = await app.request(`/api/app/forecast/rm/correction/${rm.slug}`, {
            method: "PUT", headers: json(superToken),
            body: JSON.stringify({ month: 1, year: 2026, quantity: 1, expected_version: 0 }),
        });
        expect(approveRes.status).toBe(404);
        expect(correctionRes.status).toBe(404);
    });
});

describe("RM Work Order history route", () => {
    test("returns correction audit history for the period", async () => {
        const rm = await seedRmWithHistory("CORR");
        await prisma.rMWorkOrder.create({
            data: { rm_id: rm.id, month: 1, year: 2026, quantity: 125, created_by: ROUTE_ACTOR_EMAIL },
        });
        await prisma.rMWorkOrderChange.create({ data: {
            rm_id: rm.id, month: 1, year: 2026, type: "CORRECTION_UPDATED", before: Prisma.JsonNull,
            after: { quantity: 140, reason: "Checked", version: 1 }, reason: "Checked", created_by: ROUTE_ACTOR_EMAIL,
        } });

        const historyRes = await app.request(`/api/app/forecast/rm/workorder/${rm.slug}/history?month=1&year=2026`, {
            headers: auth(readToken),
        });
        expect(historyRes.status).toBe(200);
        expect((await historyRes.json()).data.items[0]).toMatchObject({
            type: "CORRECTION_UPDATED", after: { quantity: 140, reason: "Checked", version: 1 },
        });
    });
});

const WOL_PREFIX = "FC-RM-WOL-";
const WOL_SUP_PREFIX = "FC-RM-WOLS-";
const WOL_PO_PREFIX = "PO-WOL-";

describe("GET /api/app/forecast/rm/workorders", () => {
    async function cleanupWol() {
        await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: WOL_PO_PREFIX } } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: { startsWith: WOL_PO_PREFIX } } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: WOL_PO_PREFIX } } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: WOL_PO_PREFIX } } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: WOL_PO_PREFIX } } } });
        await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: WOL_PO_PREFIX } } });
        await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
        await prisma.rMWorkOrder.deleteMany({ where: { rm: { barcode: { startsWith: WOL_PREFIX } } } });
        await prisma.supplierMaterial.deleteMany({ where: { supplier: { code: { startsWith: WOL_SUP_PREFIX } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: WOL_PREFIX } } });
        await prisma.supplier.deleteMany({ where: { code: { startsWith: WOL_SUP_PREFIX } } });
    }

    beforeEach(cleanupWol);
    afterEach(cleanupWol);

    test("lists approved Work Orders with a canonical envelope", async () => {
        const rm = await prisma.rawMaterial.create({
            data: { barcode: `${WOL_PREFIX}1`, slug: `rm-wol-1`, name: "WOL RM 1", is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
        });
        await prisma.rMWorkOrder.create({
            data: {
                rm_id: rm.id, month: 8, year: 2026, quantity: 100, status: "APPROVED",
                approved_by: ROUTE_ACTOR_EMAIL, approved_at: new Date(), created_by: ROUTE_ACTOR_EMAIL,
            },
        });

        const res = await app.request(
            "/api/app/forecast/rm/workorders?status=APPROVED&month=8&year=2026&page=1&take=25",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(
            ResponseForecastRmWorkOrderListItemSchema.array().safeParse(body.data.items).success,
        ).toBe(true);
        expect(ForecastRmWorkOrderQuerySchema.safeParse(body.data.query).success).toBe(true);
    });

    test("rejects an invalid coverage value with 400", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/workorders?coverage=INVALID",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(400);
    });

    test("allocated Workorder reset returns 409 with the blocking draft reference", async () => {
        const rm = await prisma.rawMaterial.create({
            data: { barcode: `${WOL_PREFIX}2`, slug: `rm-wol-2`, name: "WOL RM 2", is_others: false, updated_by: ROUTE_ACTOR_EMAIL },
        });
        const supplier = await prisma.supplier.create({
            data: { code: `${WOL_SUP_PREFIX}1`, name: "WOL Supplier", slug: `wol-supplier-1`, source: "LOCAL", currency: "IDR", updated_by: ROUTE_ACTOR_EMAIL },
        });
        const wo = await prisma.rMWorkOrder.create({
            data: {
                rm_id: rm.id, month: 8, year: 2026, quantity: 100, status: "APPROVED",
                approved_by: ROUTE_ACTOR_EMAIL, approved_at: new Date(), created_by: ROUTE_ACTOR_EMAIL,
            },
        });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${WOL_PO_PREFIX}BLOCK-A`, supplier_id: supplier.id, source: "FORECAST_WORK_ORDER",
                currency: "IDR", exchange_rate: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
                total_amount: 20000, total_amount_idr: 20000, supplier_payable_amount: 20000, supplier_payable_amount_idr: 20000, created_by: ROUTE_ACTOR_EMAIL, updated_by: ROUTE_ACTOR_EMAIL,
            },
        });
        const item = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WOL_PO_PREFIX}BLOCK-A-ITEM`, po_id: po.id, rm_id: rm.id,
                rm_name_snapshot: "WOL RM 2", ordered_qty: 20, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: item.id, allocated_qty: 20, created_by: ROUTE_ACTOR_EMAIL },
        });

        const res = await app.request(
            `/api/app/forecast/rm/workorder/${rm.slug}?month=8&year=2026&work_order_id=${wo.id}&expected_version=${wo.version}`,
            { method: "DELETE", headers: auth(workOrderWriteToken) },
        );
        expect(res.status).toBe(409);
        const bodyText = await res.text();
        expect(bodyText).toContain(WOL_PO_PREFIX);
        await prisma.rMForecast.create({ data: {
            rm_id: rm.id, month: 8, year: 2026, base_forecast: 100, final_forecast: 100,
            forecast_for: new Date("2026-08-01"), generated_in: new Date("2026-08-01"),
        } });
        for (const status of ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"] as const) {
            await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status } });
            for (const request of [
                { path: `/reset/${rm.slug}?month=8&year=2026`, method: "DELETE" },
                { path: "/period?month=8&year=2026", method: "DELETE" },
                { path: `/workorder/${rm.slug}?month=8&year=2026&work_order_id=${wo.id}&expected_version=${wo.version}`, method: "DELETE" },
                { path: "/bulk-reset", method: "PATCH", body: { rm_slugs: [rm.slug], month: 8, year: 2026 } },
            ]) {
                const response = await app.request(`/api/app/forecast/rm${request.path}`, {
                    method: request.method, headers: { ...auth(superToken), "Content-Type": "application/json" },
                    body: request.body ? JSON.stringify(request.body) : undefined,
                });
                expect(response.status).toBe(409);
            }
            expect(await prisma.rMForecast.count({ where: { rm_id: rm.id } })).toBe(1);
            expect(await prisma.rMWorkOrder.count({ where: { id: wo.id } })).toBe(1);
        }
        // Without a PO reference, forecast reset succeeds and keeps the Work Order.
        // A later allocation blocks forward reset but not an exact earlier period.
        await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { month: 9 } });
        const forward = await app.request(`/api/app/forecast/rm/reset/${rm.slug}?month=8&year=2026`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(forward.status).toBe(409);
        const exact = await app.request("/api/app/forecast/rm/period?month=8&year=2026", {
            method: "DELETE", headers: auth(superToken),
        });
        expect(exact.status).toBe(200);
        expect((await exact.json()).data.forecast).toBe(1);
        // Earlier allocations must not block a later forward reset.
        const later = await app.request(`/api/app/forecast/rm/reset/${rm.slug}?month=10&year=2026`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(later.status).toBe(200);
        const unrelated = await prisma.rawMaterial.create({ data: {
            slug: "rm-wol-unrelated", barcode: `${WOL_PREFIX}UNRELATED`, name: "Unrelated RM",
        } });
        const bulk = await app.request("/api/app/forecast/rm/bulk-reset", {
            method: "PATCH", headers: { ...auth(superToken), "Content-Type": "application/json" },
            body: JSON.stringify({ rm_slugs: [unrelated.slug], month: 8, year: 2026 }),
        });
        expect(bulk.status).toBe(200);
        expect(await prisma.rMWorkOrder.count({ where: { id: wo.id } })).toBe(1);
        await prisma.rMForecast.create({ data: {
            rm_id: rm.id, month: 8, year: 2026, base_forecast: 100, final_forecast: 100,
            forecast_for: new Date("2026-08-01"), generated_in: new Date("2026-08-01"),
        } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order_id: wo.id } });
        const allowed = await app.request(`/api/app/forecast/rm/reset/${rm.slug}?month=8&year=2026`, {
            method: "DELETE", headers: auth(superToken),
        });
        expect(allowed.status).toBe(200);
        expect((await allowed.json()).data.forecast).toBe(1);
        expect(await prisma.rMWorkOrder.count({ where: { id: wo.id } })).toBe(1);
    });
});

describe("planning overlay routes", () => {
    test("large two-decimal override passes HTTP validation and persists exactly", async () => {
        const rm = await seedRmWithHistory("PLAN-DEC");
        const res = await app.request("/api/app/forecast/rm/planning/override", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 1, year: 2026, quantity: 1234567.89 }),
        });
        expect(res.status).toBe(200);
        const row = await prisma.rMNeedOverride.findUnique({
            where: { rm_id_month_year: { rm_id: rm.id, month: 1, year: 2026 } },
        });
        expect(row?.quantity.toString()).toBe("1234567.89");
    });

    test("table CSV forwards selected PO horizon across the year boundary", async () => {
        await seedRmWithHistory("PLAN-CSV");
        const res = await app.request(
            `/api/app/forecast/rm/export?export_mode=table&export_columns=rm_name,open_po_monthly&search=${encodeURIComponent(RM_PREFIX)}&start_month=12&start_year=2026&po_months=2`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
        const csv = await res.text();
        expect(csv.replace(/^\uFEFF/, "").split("\r\n")[0]).toBe("RM_NAME,OPEN_PO_12/2026,OPEN_PO_1/2027");
    });
    test("bulk horizon returns count and persists", async () => {
        const rm = await seedRmWithHistory("PLAN-H");
        const res = await app.request("/api/app/forecast/rm/planning/horizon", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slugs: [rm.slug], total_need_horizon: 5 }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data.count).toBe(1);
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(param?.total_need_horizon).toBe(5);
    });

    test("duplicate slugs are rejected with 400", async () => {
        const rm = await seedRmWithHistory("PLAN-DUP");
        const res = await app.request("/api/app/forecast/rm/planning/horizon", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slugs: [rm.slug, rm.slug], total_need_horizon: 5 }),
        });
        expect(res.status).toBe(400);
    });

    test("unknown RM is 404 and writes nothing", async () => {
        const res = await app.request("/api/app/forecast/rm/planning/horizon", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slugs: ["rm-tidak-ada"], total_need_horizon: 5 }),
        });
        expect(res.status).toBe(404);
    });

    test("override zero persists with 200", async () => {
        const rm = await seedRmWithHistory("PLAN-O");
        const res = await app.request("/api/app/forecast/rm/planning/override", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 1, year: 2026, quantity: 0 }),
        });
        expect(res.status).toBe(200);
        const row = await prisma.rMNeedOverride.findUnique({
            where: { rm_id_month_year: { rm_id: rm.id, month: 1, year: 2026 } },
        });
        expect(Number(row?.quantity)).toBe(0);
    });

    test("finalized override write is 409", async () => {
        const rm = await seedRmWithHistory("PLAN-FIN");
        await prisma.rMForecast.create({
            data: {
                rm_id: rm.id, month: 1, year: 2026, status: "FINALIZED",
                base_forecast: 0, final_forecast: 0,
                forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01"),
            },
        });
        const res = await app.request("/api/app/forecast/rm/planning/override", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ rm_slug: rm.slug, month: 1, year: 2026, quantity: 5 }),
        });
        expect(res.status).toBe(409);
    });

    test("visibility returns count and hides an existing work order only", async () => {
        const rm = await seedRmWithHistory("PLAN-V");
        await prisma.rMWorkOrder.create({
            data: { rm_id: rm.id, month: 1, year: 2026, quantity: 100, created_by: ROUTE_ACTOR_EMAIL },
        });
        const res = await app.request("/api/app/forecast/rm/planning/visibility", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ rm_slugs: [rm.slug], month: 1, year: 2026, hidden: true }),
        });
        expect(res.status).toBe(200);
        expect((await res.json()).data.count).toBe(1);
    });

    test("invalid group filter is 400", async () => {
        const res = await app.request("/api/app/forecast/rm?group=IMPORT", { headers: auth(readToken) });
        expect(res.status).toBe(400);
    });

    test("report returns the standard array envelope", async () => {
        await useRmEngineMode();
        await seedRmWithHistory("PLAN-R");
        const res = await app.request(
            `/api/app/forecast/rm/planning/report?search=${encodeURIComponent(RM_PREFIX)}&start_month=1&start_year=2026`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.data)).toBe(true);
        expect(body.data.length).toBeGreaterThan(0);
    });

    test("stale selection on report is 400", async () => {
        const res = await app.request(
            "/api/app/forecast/rm/planning/report?selected_rm_slugs=rm-tidak-ada",
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(400);
    });
});

describe("removed Safety Stock Outlet and Total report keys (issue #229)", () => {
    test.each(["safety_stock_outlet", "total_safety_stock"])("POST /rm/report/csv answers 422 for the removed column %s", async (column) => {
        const res = await app.request("/api/app/forecast/rm/report/csv", {
            method: "POST",
            headers: { ...auth(readToken), "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ALL", query: { start_month: 10, start_year: 2026 }, columns: ["rm_code", column] }),
        });
        expect(res.status).toBe(422);
    });

    test("anchor-group BR19: POST /rm/report/print, /rm/report/csv, and GET /rm/export accept the recommendation_base column", async () => {
        for (const path of ["/api/app/forecast/rm/report/print", "/api/app/forecast/rm/report/csv"]) {
            const res = await app.request(path, {
                method: "POST",
                headers: { ...auth(readToken), "Content-Type": "application/json" },
                body: JSON.stringify({ scope: "ALL", query: { group: "TESTER", start_month: 10, start_year: 2026 }, columns: ["rm_code", "recommendation_base"] }),
            });
            expect(res.status).toBe(200);
        }
        const res = await app.request("/api/app/forecast/rm/export?group=TESTER&start_month=10&start_year=2026&export_mode=table&export_columns=rm_code,recommendation_base", { headers: auth(readToken) });
        expect(res.status).toBe(200);
        // Response.text() drops the UTF-8 BOM.
        expect((await res.text()).split("\r\n")[0]).toBe("RM_CODE,RECOMMENDATION_BASE");
    });

    test("GET /rm/export answers 400 for a removed column and 200 for safety_stock", async () => {
        const base = "/api/app/forecast/rm/export?start_month=10&start_year=2026&export_mode=table&export_columns=rm_code,";
        expect((await app.request(`${base}total_safety_stock`, { headers: auth(readToken) })).status).toBe(400);
        expect((await app.request(`${base}safety_stock`, { headers: auth(readToken) })).status).toBe(200);
    });
});

describe("RM category filter on the read routes (rm-category-filter BR4, AC3)", () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => `cat-${i}`).join(",");
    const reportBody = (category_slugs: string) => JSON.stringify({ scope: "ALL", query: { start_month: 10, start_year: 2026, category_slugs }, columns: ["rm_code"] });

    test.each([
        "/api/app/forecast/rm",
        "/api/app/forecast/rm/export",
        "/api/app/forecast/rm/planning/report",
    ])("GET %s answers 400 for 51 slugs and 200 for a valid list", async (path) => {
        const base = `${path}?start_month=10&start_year=2026&category_slugs=`;
        expect((await app.request(`${base}${tooMany}`, { headers: auth(readToken) })).status).toBe(400);
        expect((await app.request(`${base}botol,kemasan`, { headers: auth(readToken) })).status).toBe(200);
    });

    test.each(["/api/app/forecast/rm/report/csv", "/api/app/forecast/rm/report/print"])("POST %s answers 422 for 51 slugs and 200 for a valid list", async (path) => {
        const post = (body: string) => app.request(path, { method: "POST", headers: json(readToken), body });
        expect((await post(reportBody(tooMany))).status).toBe(422);
        expect((await post(reportBody("botol,botol"))).status).toBe(422);
        expect((await post(reportBody("botol,kemasan"))).status).toBe(200);
    });
});

describe("GET /api/app/forecast/rm/:rm_slug — FG Forecast mode (AC23, BR11)", () => {
    test("404 for an Others RM outside every ACTIVE or FAVOURITE recipe while FG Forecast is active", async () => {
        const rm = await seedOthersRm("GHOST");
        await prisma.rMForecast.create({
            data: {
                rm_id: rm.id,
                month: 11,
                year: 2026,
                base_forecast: 40,
                final_forecast: 40,
                forecast_for: new Date(Date.UTC(2026, 10, 1)),
                generated_in: new Date(Date.UTC(2026, 10, 1)),
                is_actionable: true,
                updated_by: ROUTE_ACTOR_EMAIL,
            },
        });
        const previous = await snapshotForecastSetting();
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, fg_forecast_active: true },
            update: { fg_forecast_active: true },
        });

        try {
            const res = await app.request(`/api/app/forecast/rm/${rm.slug}?month=11&year=2026`, { headers: auth(readToken) });
            expect(res.status).toBe(404);
        } finally {
            await restoreForecastSetting(previous);
        }
    });
});
