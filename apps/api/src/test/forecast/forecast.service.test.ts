import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool, type PoolClient } from "pg";
import { Prisma } from "@prisma/client";
import { parse } from "csv-parse/sync";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import {
    run, get, reportRows, exportCsv, detail, updateManual, updateOthersSafetyPercentage, upsertSafetyRatio, finalize, unfinalize, deleteByPeriod, resetByItem, bulkReset, bulkResetOthers,
    buildSafetyStockResetWhere,
} from "../../modules/application/forecast/forecast.service.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { updateGlobalSettings } from "../../modules/application/forecast/settings/settings.service.js";
import { getForecast } from "../../modules/application/forecast/internal/forecast.read.shared.js";
import { ResponseForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { WAREHOUSE_SAFETY_DEFAULTS } from "@erp/shared/forecast/settings/settings.schema";

const ACTOR = "forecast.service@test.local";
const FG_PREFIX = "FC-SVC-";
const CHANNEL_PREFIX = "FC_SVC_";

const createCountingDatabase = <T extends object>(database: T): {
    db: T;
    callCount: () => number;
} => {
    let calls = 0;
    const wrap = <U extends object>(target: U): U =>
        new Proxy(target, {
            get(current, property, receiver): unknown {
                const value: unknown = Reflect.get(current, property, receiver);
                if (typeof value === "function") {
                    return (...args: unknown[]) => {
                        if (property === "$transaction" && typeof args[0] === "function") {
                            const callback = args[0];
                            return Reflect.apply(value, current, [
                                (tx: Prisma.TransactionClient) => Reflect.apply(callback, undefined, [wrap(tx)]),
                                ...args.slice(1),
                            ]);
                        }
                        calls += 1;
                        return Reflect.apply(value, current, args);
                    };
                }
                return typeof value === "object" && value !== null
                    ? wrap(value)
                    : value;
            },
        });
    return { db: wrap(database), callCount: () => calls };
};

type ForecastLockKey = { item_id: string; month: number; year: number };

async function waitForForecastLockWait(
    observer: PoolClient,
    holderPid: number,
): Promise<void> {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
        const result = await observer.query<{ waiting: boolean }>(`
            SELECT EXISTS (
                SELECT 1
                FROM pg_stat_activity
                WHERE pid <> $1
                  AND wait_event_type = 'Lock'
                  AND query LIKE '%FROM "forecasts"%'
            ) AS waiting
        `, [holderPid]);
        if (result.rows[0]?.waiting) return;
        await Bun.sleep(10);
    }
    throw new Error("Forecast operation did not block on the row lock");
}

async function runWhileForecastLocked<T>(
    key: ForecastLockKey,
    operation: () => Promise<T>,
    mutateBeforeRelease?: (holder: PoolClient) => Promise<void>,
): Promise<T> {
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
    const holder = await pool.connect();
    const observer = await pool.connect();
    let transactionOpen = false;
    try {
        await holder.query("BEGIN");
        transactionOpen = true;
        const pidResult = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        const holderPid = pidResult.rows[0]?.pid;
        if (holderPid === undefined) throw new Error("Unable to identify lock-holder connection");

        await holder.query(
            `SELECT id FROM "forecasts" WHERE item_id = $1 AND month = $2 AND year = $3 FOR UPDATE`,
            [key.item_id, key.month, key.year],
        );
        if (mutateBeforeRelease) await mutateBeforeRelease(holder);

        let settled = false;
        // Observe rejection immediately: after COMMIT the waiting operation may
        // reject before the holder query resolves on a slower CI runner.
        const pendingOperation = operation().then(
            (value) => ({ ok: true as const, value }),
            (error: unknown) => ({ ok: false as const, error }),
        ).finally(() => {
            settled = true;
        });
        await waitForForecastLockWait(observer, holderPid);
        expect(settled).toBe(false);

        await holder.query("COMMIT");
        transactionOpen = false;
        const outcome = await pendingOperation;
        if (!outcome.ok) throw outcome.error;
        return outcome.value;
    } finally {
        if (transactionOpen) await holder.query("ROLLBACK");
        holder.release();
        observer.release();
        await pool.end();
    }
}

async function waitForFinishGoodLockWait(
    observer: PoolClient,
    holderPid: number,
): Promise<void> {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
        const result = await observer.query<{ waiting: boolean }>(`
            SELECT EXISTS (
                SELECT 1
                FROM pg_stat_activity
                WHERE pid <> $1
                  AND wait_event_type = 'Lock'
                  AND query LIKE '%FROM "items"%'
            ) AS waiting
        `, [holderPid]);
        if (result.rows[0]?.waiting) return;
        await Bun.sleep(10);
    }
    throw new Error("Forecast run did not block on the finish-good row lock");
}

async function runWhileFinishGoodLocked<T>(
    fgId: string,
    operation: () => Promise<T>,
    mutateBeforeRelease: (holder: PoolClient) => Promise<void>,
): Promise<T> {
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
    const holder = await pool.connect();
    const observer = await pool.connect();
    let transactionOpen = false;
    try {
        await holder.query("BEGIN");
        transactionOpen = true;
        const pidResult = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        const holderPid = pidResult.rows[0]?.pid;
        if (holderPid === undefined) throw new Error("Unable to identify lock-holder connection");

        await holder.query(
            `SELECT id FROM "items" WHERE id = $1 FOR UPDATE`,
            [fgId],
        );
        await mutateBeforeRelease(holder);

        let settled = false;
        const pendingOperation = operation().then(
            (value) => ({ ok: true as const, value }),
            (error: unknown) => ({ ok: false as const, error }),
        ).finally(() => {
            settled = true;
        });
        await waitForFinishGoodLockWait(observer, holderPid);
        expect(settled).toBe(false);

        await holder.query("COMMIT");
        transactionOpen = false;
        const outcome = await pendingOperation;
        if (!outcome.ok) throw outcome.error;
        return outcome.value;
    } finally {
        if (transactionOpen) await holder.query("ROLLBACK");
        holder.release();
        observer.release();
        await pool.end();
    }
}

describe("forecast reset transaction safeguards", () => {
    test("groups safety-stock keys by period instead of one OR branch per row", () => {
        const keys = [
            { item_id: "fg-1", month: 1, year: 2026 },
            { item_id: "fg-2", month: 1, year: 2026 },
            { item_id: "fg-1", month: 2, year: 2026 },
            { item_id: "fg-2", month: 2, year: 2026 },
        ];

        expect(buildSafetyStockResetWhere(keys)).toEqual({
            OR: [
                { month: 1, year: 2026, item_id: { in: ["fg-1", "fg-2"] } },
                { month: 2, year: 2026, item_id: { in: ["fg-1", "fg-2"] } },
            ],
        });
    });
});

async function cleanupDeleteRollbackTrigger() {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_block_forecast_safety_delete ON "fg_safety_stocks"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_block_forecast_safety_delete()`;
}

async function cleanupAuditRollbackTrigger() {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_block_forecast_reset_audit ON "logging_activities"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_block_forecast_reset_audit()`;
}

async function cleanupOthersSafetyFailureTrigger() {
    await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_fail_others_safety_write ON "fg_safety_stocks"`;
    await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_fail_others_safety_write()`;
}

async function cleanup() {
    await cleanupDeleteRollbackTrigger();
    await cleanupAuditRollbackTrigger();
    await cleanupOthersSafetyFailureTrigger();
    warehouseId = undefined;
    await fixture.cleanup();
    await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: "fc-svc-member-order-" } } });
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: "TEST-GROUP-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

const fixture = itemForecastFixture({ prefix: FG_PREFIX });
let warehouseId: string | undefined;

// An FG item with the parameter row (S8); the name keeps the "Forecast Service" text.
async function createFg(suffix: string, params: { z_value?: number; lead_time?: number } = {}) {
    const base = await fixture.createFgItem({ suffix, withParam: false });
    await prisma.finishGoodForecastParam.create({
        data: { item_id: base.id, item_type: "FG", z_value: params.z_value ?? 1.65, lead_time: params.lead_time ?? 30 },
    });
    return prisma.item.update({ where: { id: base.id }, data: { name: `Forecast Service ${suffix}` } });
}

// Same category, unit, and size rows as the shared fixture (it upserts them by the same slugs).
async function createFgItems(rows: Array<{ id?: string; sku: string; name: string }>) {
    const slug = FG_PREFIX.toLowerCase();
    const category = await prisma.itemCategory.upsert({ where: { slug: `${slug}kategori` }, create: { slug: `${slug}kategori`, name: `${FG_PREFIX}KATEGORI` }, update: {} });
    const unit = await prisma.unit.upsert({ where: { slug: `${slug}unit` }, create: { slug: `${slug}unit`, name: `${FG_PREFIX}UNIT` }, update: {} });
    const size = await prisma.finishGoodSize.upsert({ where: { size: 9901 }, create: { size: 9901 }, update: {} });
    await prisma.item.createMany({
        data: rows.map((row) => ({ ...row, type: "FG" as const, category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN" as const, updated_by: ACTOR })),
    });
}

async function createFgItemBySku(sku: string, name: string) {
    await createFgItems([{ sku, name }]);
    return prisma.item.findUniqueOrThrow({ where: { sku } });
}

// Live GOOD stock at one live Warehouse (S8 BR3, ADR 0023); the old tests wrote one month row.
async function setStock(itemId: string, qty: number, condition: "GOOD" | "REJECT" = "GOOD") {
    warehouseId ??= (await fixture.createWarehouse("main")).id;
    await fixture.setWarehouseStock(itemId, warehouseId, qty, condition);
}

async function createChannel(suffix: string) {
    return prisma.issuanceChannel.create({
        data: { code: `${CHANNEL_PREFIX}${suffix}`, name: `Forecast Service ${suffix}`, created_by: ACTOR },
    });
}

async function createGroupSalesFixtures() {
    const alpha = await prisma.forecastGroup.create({
        data: { name: "Alpha", name_key: "TEST-GROUP-SALES-ALPHA" },
    });
    const beta = await prisma.forecastGroup.create({
        data: { name: "Beta", name_key: "TEST-GROUP-SALES-BETA" },
    });
    const a = await createFg("GROUP-SALES-A");
    const b = await createFg("GROUP-SALES-B");
    const sibling = await createFg("GROUP-SALES-C");
    const ungrouped = await createFg("GROUP-SALES-0");
    const first = await createChannel("GROUP-SALES-1");
    const second = await createChannel("GROUP-SALES-2");
    for (const [fg, group, role] of [
        [a, alpha, "MAIN_BOTTLE"],
        [b, beta, "MAIN_BOTTLE"],
        // A second Main Bottle: only Main Bottle sales order the groups.
        [sibling, beta, "MAIN_BOTTLE"],
    ] as const) {
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: role },
        });
    }
    await prisma.itemIssuance.createMany({ data: [
        { item_id: a.id, item_type: "FG", channel_id: first.id, year: 2025, month: 11, qty: 5000, created_by: ACTOR },
        { item_id: a.id, item_type: "FG", channel_id: first.id, year: 2025, month: 12, qty: 100, created_by: ACTOR },
        { item_id: b.id, item_type: "FG", channel_id: first.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
        { item_id: b.id, item_type: "FG", channel_id: second.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
        { item_id: sibling.id, item_type: "FG", channel_id: first.id, year: 2025, month: 12, qty: 40, created_by: ACTOR },
        { item_id: ungrouped.id, item_type: "FG", channel_id: first.id, year: 2025, month: 12, qty: 5000, created_by: ACTOR },
    ] });
    for (const fg of [a, b, sibling, ungrouped]) {
        await prisma.forecast.create({ data: {
            item_id: fg.id, item_type: "FG", month: 1, year: 2026,
            base_forecast: 100, final_forecast: 100,
            need_produce: fg.id === a.id ? 500 : 10,
            status: fg.id === sibling.id ? "ADJUSTED" : "DRAFT",
            forecast_for: new Date("2026-01-01T00:00:00.000Z"),
            generated_in: new Date("2025-12-01T00:00:00.000Z"),
        } });
    }
    return { a, b, sibling, ungrouped, first };
}

async function createMemberOrderFixtures() {
    const group = await prisma.forecastGroup.create({
        data: { name: "Member order", name_key: "TEST-GROUP-MEMBER-ORDER" },
    });
    const specs = [
        { key: "Z-P120", category: "PERFUME INTENSE", size: 120, role: "SINGLE" },
        { key: "Y-E120", category: "EXT", size: 120, role: "SINGLE" },
        { key: "X-P110", category: "Parfum", size: 110, role: "SINGLE" },
        { key: "W-E110", category: "EXT", size: 110, role: "SINGLE" },
        // An FG item always has a size (items_type_fields_check): the "unknown size" case uses a size outside 2 and 15, below 10.
        { key: "V-P-UNKNOWN-SIZE", category: "PERFUME INTENSE", size: 9, role: "SINGLE" },
        { key: "V-V2E", category: "perfume intense", size: 2, role: "SINGLE" },
        { key: "U-V2P", category: "ext", size: 2, role: "SINGLE" },
        { key: "T-ATOM", category: "Atomizer", size: 10, role: "ATOMIZER" },
        { key: "S-15", category: "Glass Woman", size: 15, role: "SINGLE" },
        { key: "R-OTHER", category: "Unclassified", size: 10, role: null },
        { key: "Q-MISSING", category: "Missing", size: 9, role: null },
        { key: "B-DISPLAY", category: "Display Parfum", size: 120, role: "MAIN_BOTTLE" },
        { key: "A-TESTER", category: "Tester EXT", size: 15, role: "VIAL" },
    ] as const;
    const rows = [];
    for (const [index, spec] of specs.entries()) {
        const fg = await createFg(`MEMBER-${spec.key}`);
        const category = await prisma.itemCategory.create({
            data: {
                slug: `fc-svc-member-order-${index}`,
                name: spec.category,
            },
        });
        const size = await prisma.finishGoodSize.upsert({
            where: { size: spec.size },
            create: { size: spec.size },
            update: {},
        });
        await prisma.item.update({
            where: { id: fg.id },
            data: { category_id: category.id, size_id: size.id },
        });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { forecast_group_id: group.id, forecast_role: spec.role },
        });
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 1,
                year: 2026,
                status: "DRAFT",
                base_forecast: 100,
                final_forecast: 100,
                need_produce: index + 1,
                forecast_for: new Date("2026-01-01T00:00:00.000Z"),
                generated_in: new Date("2025-12-01T00:00:00.000Z"),
            },
        });
        rows.push(fg);
    }
    return rows;
}

const groupSalesQuery = {
    search: `${FG_PREFIX}GROUP-SALES-`, start_month: 1,
    start_year: 2026, horizon: 1, take: 1,
};

type RankGroupSpec = { name: string; sales: number; members: number };
type RankedGroup = { name: string; group: { id: string }; fgs: Array<{ id: string; sku: string }> };

const RANK_SEVEN_GROUPS: RankGroupSpec[] = [
    { name: "G1", sales: 700, members: 5 },
    { name: "G2", sales: 600, members: 5 },
    { name: "G3", sales: 500, members: 5 },
    { name: "G4", sales: 400, members: 5 },
    { name: "G5", sales: 300, members: 9 },
    { name: "G6", sales: 200, members: 5 },
    { name: "G7", sales: 100, members: 5 },
];

const rankQuery = {
    search: `${FG_PREFIX}RANK-`, start_month: 1,
    start_year: 2026, horizon: 1, take: 25,
};

// Last-month sales sit on the first member of each group (issued in 2025-12).
async function createRankedGroups(specs: RankGroupSpec[]): Promise<RankedGroup[]> {
    const channel = await createChannel("RANK");
    const groups: RankedGroup[] = [];
    for (const spec of specs) {
        const key = spec.name.toUpperCase();
        const group = await prisma.forecastGroup.create({
            data: { name: spec.name, name_key: `TEST-GROUP-RANK-${key}` },
        });
        const fgs: Array<{ id: string; sku: string }> = [];
        for (let index = 0; index < spec.members; index += 1) {
            const fg = await createFg(`RANK-${key}-${index}`);
            await prisma.finishGoodForecastParam.update({
                where: { item_id: fg.id, item_type: "FG" },
                data: { forecast_group_id: group.id, forecast_role: "SINGLE" },
            });
            fgs.push(fg);
        }
        if (spec.sales > 0) {
            await prisma.itemIssuance.create({ data: {
                item_id: fgs[0]!.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: spec.sales, created_by: ACTOR,
            } });
        }
        groups.push({ name: spec.name, group, fgs });
    }
    return groups;
}

const rankByGroupName = (
    items: Array<{ forecast_group: { name: string } | null; forecast_group_rank?: number | null }>,
): Record<string, number | null | undefined> =>
    Object.fromEntries(items.map((item) => [item.forecast_group?.name ?? "NONE", item.forecast_group_rank]));

beforeEach(cleanup);
afterEach(cleanup);

describe("forecast.service.run", () => {
    test("throws NotFoundError when the target item_id doesn't exist", async () => {
        await expect(
            run({ item_id: "b0000000-0000-4000-8000-000000000000", start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("FG tidak ditemukan");
    });

    test("creates Forecast + FGSafetyStock rows from real FGIssuance history", async () => {
        const fg = await createFg("RUN1");
        const channel = await createChannel("RUN1");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const result = await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR);
        expect(result.processed_record_count).toBe(3);

        const rows = await prisma.forecast.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
        expect(rows).toHaveLength(3);
        expect(rows[0]?.is_actionable).toBe(true);
        expect(Number(rows[0]?.base_forecast)).toBeGreaterThan(0);
        expect(rows[0]?.updated_by).toBe(ACTOR);

        const ss = await prisma.fGSafetyStock.findFirst({ where: { item_id: fg.id, item_type: "FG" } });
        expect(ss).not.toBeNull();
    });

    test("throws BadRequestError when the FG exists but has zero anchor-month issuance history", async () => {
        const fg = await createFg("RUN2");
        await expect(
            run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance");
    });

    test("rejects an FG with old history but no issuance in the anchor month", async () => {
        const fg = await createFg("RUN-ANCHOR");
        const channel = await createChannel("RUN-ANCHOR");
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 10, qty: 100, created_by: ACTOR },
        });

        await expect(
            run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance pada bulan anchor 12/2025");
    });

    test("does not change forecast or safety stock when rerunning a FINALIZED period", async () => {
        const fg = await createFg("RUN3");
        const channel = await createChannel("RUN3");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const request = {
            item_id: fg.id, item_type: "FG",
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            model_used: "SIMPLE_MOVING_AVERAGE" as const,
        };
        await run(request, ACTOR);
        await finalize({ month: 1, year: 2026 }, ACTOR);

        const forecastBefore = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        const safetyStockBefore = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });

        await prisma.itemIssuance.updateMany({
            where: { item_id: fg.id, item_type: "FG" },
            data: { qty: 1_000 },
        });
        const rerunResult = await run(request, "rerun@test.local");

        const forecastAfter = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        const safetyStockAfter = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });

        expect(forecastAfter).toEqual(forecastBefore);
        expect(safetyStockAfter).toEqual(safetyStockBefore);
        expect(rerunResult.processed_record_count).toBe(0);
    });

    test("rerun recalculates a period again after it is unfinalized", async () => {
        const fg = await createFg("RUN-UNFIN");
        const channel = await createChannel("RUN-UNFIN");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }
        const request = {
            item_id: fg.id,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            model_used: "SIMPLE_MOVING_AVERAGE" as const,
        };
        await run(request, ACTOR);
        await finalize({ month: 1, year: 2026 }, ACTOR);
        const before = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });

        const result = await unfinalize({ month: 1, year: 2026 }, "unfinalizer@test.local");
        expect(result.count).toBeGreaterThanOrEqual(1);
        const reopened = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(reopened.status).toBe("DRAFT");
        expect(reopened.updated_by).toBe("unfinalizer@test.local");

        await prisma.itemIssuance.updateMany({ where: { item_id: fg.id, item_type: "FG" }, data: { qty: 1_000 } });
        const rerun = await run(request, "rerun@test.local");

        const after = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(rerun.processed_record_count).toBe(1);
        expect(Number(after.base_forecast)).not.toBe(Number(before.base_forecast));
        expect(after.updated_by).toBe("rerun@test.local");
    });

    test("keeps forecast and safety stock consistent when run races finalize", async () => {
        const target = await createFg("RACE1");
        const channel = await createChannel("RACE");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: target.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const request = {
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            model_used: "SIMPLE_MOVING_AVERAGE" as const,
        };
        await run({ ...request, item_id: target.id }, ACTOR);

        const targetForecastBefore = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: target.id, month: 1, year: 2026 } },
        });
        const targetSafetyBefore = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: target.id, month: 1, year: 2026 } },
        });

        await prisma.itemIssuance.updateMany({
            where: { item_id: target.id, item_type: "FG" },
            data: { qty: 1_000 },
        });

        let rerunPromise: ReturnType<typeof run> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.forecast.updateMany({
                where: { item_id: target.id, month: 1, year: 2026 },
                data: { status: "FINALIZED", updated_by: "finalizer@test.local" },
            });
            rerunPromise = run({ ...request, item_id: target.id }, "rerun@test.local");
        });

        if (!rerunPromise) throw new Error("rerun forecast tidak dimulai");
        const rerunResult = await rerunPromise;

        const targetForecastAfter = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: target.id, month: 1, year: 2026 } },
        });
        const targetSafetyAfter = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: target.id, month: 1, year: 2026 } },
        });

        expect(targetForecastAfter.status).toBe("FINALIZED");
        expect(targetForecastAfter.base_forecast).toEqual(targetForecastBefore.base_forecast);
        expect(targetForecastAfter.final_forecast).toEqual(targetForecastBefore.final_forecast);
        expect(targetSafetyAfter).toEqual(targetSafetyBefore);
        expect(rerunResult.processed_record_count).toBe(0);
    });
});

describe("forecast.service.get", () => {
    test("excludes New Launching and Discontinue FG from live Forecast", async () => {
        for (const status of ["NEW_LAUNCHING", "DISCONTINUE"] as const) {
            const fg = await createFg(`LIVE-EXCLUDED-${status}`);
            await prisma.item.update({ where: { id: fg.id }, data: { status } });
            const result = await get({ search: fg.sku, start_month: 1, start_year: 2026, horizon: 2 });
            expect(result.total).toBe(0);
            expect(result.items).toEqual([]);
        }
    });
    async function createOthersReadFixtures() {
        const regular = [
            await createFg("FG-OTHERS-FILTER-REGULAR-A"),
            await createFg("FG-OTHERS-FILTER-REGULAR-B"),
        ];
        const others = [
            await createFg("FG-OTHERS-FILTER-OTHERS-A"),
            await createFg("FG-OTHERS-FILTER-OTHERS-B"),
            await createFg("FG-OTHERS-FILTER-OTHERS-C"),
        ];
        const pendingOthers = await createFg("FG-OTHERS-FILTER-DISCONTINUE");
        const deletedOthers = await createFg("FG-OTHERS-FILTER-DELETED");
        await prisma.item.updateMany({
            where: { id: { in: [...others, pendingOthers, deletedOthers].map((fg) => fg.id) } },
            data: { is_others: true },
        });
        await prisma.item.update({
            where: { id: pendingOthers.id },
            data: { status: "DISCONTINUE" },
        });
        await prisma.item.update({
            where: { id: deletedOthers.id },
            data: { deleted_at: new Date() },
        });
        await prisma.forecast.createMany({
            data: [...regular, ...others].map((fg, index) => ({
                item_id: fg.id, item_type: "FG",
                month: 1,
                year: 2026,
                status: "DRAFT",
                base_forecast: 10,
                final_forecast: 10,
                need_produce: index + 1,
                forecast_for: new Date("2026-01-01T00:00:00.000Z"),
                generated_in: new Date("2025-12-01T00:00:00.000Z"),
            })),
        });
        return { regular, others };
    }

    test("is_others filters eligible FG rows across list query branches and pagination", async () => {
        const { regular, others } = await createOthersReadFixtures();
        const baseQuery = {
            search: `${FG_PREFIX}FG-OTHERS-FILTER-`,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            take: 2,
            sortOrder: "asc" as const,
        };
        const scenarios = [
            { sortBy: "sku" as const },
            { sortBy: "need_produce" as const },
            { sortBy: "sku" as const, status: "DRAFT" as const },
        ];

        for (const scenario of scenarios) {
            const query = { ...baseQuery, ...scenario };
            const firstOthersPage = await get({ ...query, is_others: true, page: 1 });
            const secondOthersPage = await get({ ...query, is_others: true, page: 2 });
            expect(firstOthersPage.total).toBe(3);
            expect(secondOthersPage.total).toBe(3);
            expect([...firstOthersPage.items, ...secondOthersPage.items].map((item) => item.item_id))
                .toEqual(others.map((fg) => fg.id));

            for (const isOthers of [undefined, false] as const) {
                const regularQuery = {
                    ...query,
                    take: 25,
                    ...(isOthers === undefined ? {} : { is_others: isOthers }),
                };
                const regularPage = await get(regularQuery);
                expect(regularPage.total).toBe(2);
                expect(regularPage.items.map((item) => item.item_id))
                    .toEqual(regular.map((fg) => fg.id));
            }
        }
    });

    test("CSV export with is_others=true contains only eligible FG Others rows", async () => {
        const { regular, others } = await createOthersReadFixtures();
        const csv = (await exportCsv({
            search: `${FG_PREFIX}FG-OTHERS-FILTER-`,
            is_others: true,
            start_month: 1,
            start_year: 2026,
            horizon: 2,
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
        })).toString("utf8");

        expect(csv.startsWith("\uFEFF")).toBe(true);
        for (const fg of others) expect(csv).toContain(fg.sku);
        for (const fg of regular) expect(csv).not.toContain(fg.sku);
        expect(csv).not.toContain("FG-OTHERS-FILTER-DISCONTINUE");
        expect(csv).not.toContain("FG-OTHERS-FILTER-DELETED");
        const [rawHeader, ...dataRows] = csv.split("\r\n");
        const header = rawHeader?.replace(/^\uFEFF/, "");
        expect(header).toContain("NEED_PRODUCE");
        const forecastRows = dataRows.filter((line) => others.some((fg) => line.includes(fg.sku)));
        expect(forecastRows).toHaveLength(6);
        const needIndex = header!.split(",").indexOf("NEED_PRODUCE");
        expect(needIndex).toBeGreaterThan(-1);
        expect(forecastRows.every((line) => line.split(",")[needIndex] === "10")).toBe(true);
    });

    for (const sortBy of ["sku", "need_produce"] as const) {
        for (const sortOrder of ["asc", "desc"] as const) {
            for (const status of [undefined, "DRAFT"] as const) {
                test(`orders group members by product hierarchy with ${sortBy}/${sortOrder}/${status ?? "all"}`, async () => {
                    const rows = await createMemberOrderFixtures();
                    const query = {
                        search: `${FG_PREFIX}MEMBER-`,
                        start_month: 1,
                        start_year: 2026,
                        horizon: 1,
                        take: 25,
                        sortBy,
                        sortOrder,
                        status,
                    };
                    const expected = rows.map((fg) => fg.sku);
                    const full = await get(query);
                    expect(full.items.map((item) => item.sku)).toEqual(expected);
                    expect(full.total).toBe(rows.length);

                    const pages = [];
                    for (let page = 1; page <= Math.ceil(rows.length / 3); page++) {
                        pages.push(await get({ ...query, take: 3, page }));
                    }
                    const codes = pages.flatMap((page) =>
                        page.items.map((item) => item.sku),
                    );
                    expect(codes).toEqual(expected);
                    expect(new Set(codes).size).toBe(rows.length);
                    expect(full.items.at(-1)?.forecast_group?.role).toBe("VIAL");

                    const filtered = await get({
                        ...query,
                        search: `${FG_PREFIX}MEMBER-V-V2E`,
                    });
                    expect(filtered.total).toBe(1);
                    expect(filtered.items[0]?.sku).toBe(rows[5]?.sku);
                });
            }
        }
    }

    test("orders groups by last-month sales before pagination across the year boundary", async () => {
        const { a, b, sibling, ungrouped } = await createGroupSalesFixtures();
        const pages = await Promise.all([1, 2, 3, 4].map((page) => get({ ...groupSalesQuery, page })));
        expect(pages.flatMap((page) => page.items.map((item) => item.sku)))
            .toEqual([b.sku, sibling.sku, a.sku, ungrouped.sku]);
        expect(pages.map((page) => page.total)).toEqual([4, 4, 4, 4]);
    });

    test("orders groups by Main Bottle sales M-1 only; the rank keeps the sales of every member", async () => {
        const { a, b, sibling, ungrouped } = await createGroupSalesFixtures();
        // Beta's sibling becomes an Atomizer with 1000: the rank moves, the order does not (Alpha MB 100 > Beta MB 80).
        await prisma.finishGoodForecastParam.update({ where: { item_id: sibling.id, item_type: "FG" }, data: { forecast_role: "ATOMIZER" } });
        await prisma.itemIssuance.updateMany({ where: { item_id: sibling.id, year: 2025, month: 12 }, data: { qty: 1000 } });
        const result = await get({ ...groupSalesQuery, take: 10 });
        expect(result.items.map((item) => item.sku)).toEqual([a.sku, b.sku, sibling.sku, ungrouped.sku]);
        expect(rankByGroupName(result.items)).toEqual({ Alpha: 2, Beta: 1, NONE: null });
        const sorted = await get({ ...groupSalesQuery, take: 10, sortBy: "need_produce", sortOrder: "desc" });
        expect(sorted.items.map((item) => item.sku)).toEqual([a.sku, b.sku, sibling.sku, ungrouped.sku]);
    });

    for (const sortBy of ["sku", "need_produce"] as const) {
        for (const sortOrder of ["asc", "desc"] as const) {
            for (const status of [undefined, "DRAFT"] as const) {
                test(`keeps group sales descending with ${sortBy}/${sortOrder}/${status ?? "all"}`, async () => {
                    const { a, b, sibling, ungrouped } = await createGroupSalesFixtures();
                    const result = await get({ ...groupSalesQuery, take: 10, sortBy, sortOrder, status });
                    const expected = status
                        ? [b.sku, a.sku, ungrouped.sku]
                        : sortBy === "sku" && sortOrder === "desc"
                          ? [sibling.sku, b.sku, a.sku, ungrouped.sku]
                          : [b.sku, sibling.sku, a.sku, ungrouped.sku];
                    expect(result.items.map((item) => item.sku)).toEqual(expected);
                    expect(result.total).toBe(status ? 3 : 4);
                });
            }
        }
    }

    test("keeps complete group sales when search hides a contributing sibling", async () => {
        const { b, sibling } = await createGroupSalesFixtures();
        await prisma.item.update({
            where: { id: sibling.id },
            data: { sku: `${FG_PREFIX}HIDDEN-SALES-C`, name: "Hidden contributing sibling" },
        });
        const result = await get(groupSalesQuery);
        expect(result.items[0]?.sku).toBe(b.sku);
        expect(result.total).toBe(3);
    });

    test("recomputes sales for the selected period and treats missing last-month sales as zero", async () => {
        const { a, b, first } = await createGroupSalesFixtures();
        await prisma.itemIssuance.create({ data: {
            item_id: a.id, item_type: "FG", channel_id: first.id, year: 2026, month: 1, qty: 200, created_by: ACTOR,
        } });
        expect((await get(groupSalesQuery)).items[0]?.sku).toBe(b.sku);
        expect((await get({ ...groupSalesQuery, start_month: 2 })).items[0]?.sku).toBe(a.sku);
        expect((await get({ ...groupSalesQuery, start_month: 3 })).items[0]?.sku).toBe(a.sku);
    });

    test("breaks equal group sales by group name", async () => {
        const { a, first } = await createGroupSalesFixtures();
        await prisma.itemIssuance.update({
            where: { item_id_channel_id_year_month: { item_id: a.id, channel_id: first.id, year: 2025, month: 12 } },
            data: { qty: 120 },
        });
        expect((await get(groupSalesQuery)).items[0]?.sku).toBe(a.sku);
    });

    for (const exclusion of ["deleted", "pending", "others"] as const) {
        test(`excludes ${exclusion} siblings from group sales`, async () => {
            const { a, sibling } = await createGroupSalesFixtures();
            await prisma.item.update({
                where: { id: sibling.id },
                data: exclusion === "deleted" ? { deleted_at: new Date() }
                    : exclusion === "pending" ? { status: "DISCONTINUE" } : { is_others: true },
            });
            const result = await get(groupSalesQuery);
            expect(result.items[0]?.sku).toBe(a.sku);
            expect(result.total).toBe(3);
        });
    }

    test("keeps groups contiguous without role display priority and puts ungrouped rows last across pages", async () => {
        const alpha = await prisma.forecastGroup.create({
            data: { name: "Alpha", name_key: "TEST-GROUP-ALPHA" },
        });
        const beta = await prisma.forecastGroup.create({
            data: { name: "Beta", name_key: "TEST-GROUP-BETA" },
        });
        const rows = await Promise.all([
            createFg("GRP-Z-ANCHOR"),
            createFg("GRP-A-MIRROR"),
            createFg("GRP-B-ATOM"),
            createFg("GRP-C-INDEPENDENT"),
            createFg("GRP-D-NULL"),
            createFg("GRP-E-BETA"),
            createFg("GRP-0-UNGROUPED"),
        ]);
        const roles = ["MAIN_BOTTLE", "VIAL", "ATOMIZER", "SINGLE", null] as const;
        for (const [index, role] of roles.entries()) {
            await prisma.finishGoodForecastParam.update({
                where: { item_id: rows[index]!.id, item_type: "FG" },
                data: { forecast_group_id: alpha.id, forecast_role: role },
            });
        }
        await prisma.finishGoodForecastParam.update({
            where: { item_id: rows[5]!.id, item_type: "FG" },
            data: { forecast_group_id: beta.id, forecast_role: "MAIN_BOTTLE" },
        });

        const query = {
            search: `${FG_PREFIX}GRP-`,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            take: 4,
            sortBy: "sku" as const,
            sortOrder: "asc" as const,
        };
        const page1 = await get({ ...query, page: 1 });
        const page2 = await get({ ...query, page: 2 });
        const items = [...page1.items, ...page2.items];

        expect(items.map((item) => item.sku)).toEqual([
            `${FG_PREFIX}GRP-A-MIRROR`,
            `${FG_PREFIX}GRP-B-ATOM`,
            `${FG_PREFIX}GRP-C-INDEPENDENT`,
            `${FG_PREFIX}GRP-D-NULL`,
            `${FG_PREFIX}GRP-Z-ANCHOR`,
            `${FG_PREFIX}GRP-E-BETA`,
            `${FG_PREFIX}GRP-0-UNGROUPED`,
        ]);
        expect(items[0]?.forecast_group).toEqual({
            id: alpha.id,
            name: "Alpha",
            role: "VIAL",
        });
        expect(items.at(-1)?.forecast_group).toBeNull();
        expect(page1.total).toBe(7);
        expect(new Set(items.map((item) => item.item_id)).size).toBe(7);
    });

    test("ranks forecast groups by last-month sales, highest first (BR1, AC1)", async () => {
        await createRankedGroups([
            { name: "A", sales: 500, members: 1 },
            { name: "B", sales: 300, members: 1 },
            { name: "C", sales: 900, members: 1 },
        ]);
        const result = await get(rankQuery);
        expect(rankByGroupName(result.items)).toEqual({ A: 2, B: 3, C: 1 });
    });

    test("breaks equal last-month sales by group name key (BR1, AC2)", async () => {
        await createRankedGroups([
            { name: "Beta", sales: 400, members: 1 },
            { name: "Alpha", sales: 400, members: 1 },
        ]);
        const result = await get(rankQuery);
        expect(rankByGroupName(result.items)).toEqual({ Alpha: 1, Beta: 2 });
    });

    test("ranks only groups with last-month sales above zero (BR2, AC3)", async () => {
        await createRankedGroups([
            { name: "P1", sales: 400, members: 1 },
            { name: "P2", sales: 300, members: 1 },
            { name: "P3", sales: 200, members: 1 },
            { name: "P4", sales: 100, members: 1 },
            { name: "Z1", sales: 0, members: 1 },
            { name: "Z2", sales: 0, members: 1 },
            { name: "Z3", sales: 0, members: 1 },
        ]);
        const result = await get(rankQuery);
        expect(rankByGroupName(result.items)).toEqual({
            P1: 1, P2: 2, P3: 3, P4: 4, Z1: null, Z2: null, Z3: null,
        });
    });

    test("keeps the rank across pages, so page 2 shows the rest of rank 4 and ranks 5 to 7 (BR3, AC4)", async () => {
        await createRankedGroups(RANK_SEVEN_GROUPS);
        const page1 = await get({ ...rankQuery, page: 1 });
        const page2 = await get({ ...rankQuery, page: 2 });
        expect(page1.total).toBe(39);
        expect(page1.items.map((item) => item.forecast_group_rank)).toEqual([
            1, 1, 1, 1, 1,
            2, 2, 2, 2, 2,
            3, 3, 3, 3, 3,
            4, 4, 4, 4, 4,
            5, 5, 5, 5, 5,
        ]);
        expect(page2.items.map((item) => item.forecast_group_rank)).toEqual([
            5, 5, 5, 5,
            6, 6, 6, 6, 6,
            7, 7, 7, 7, 7,
        ]);
    });

    test("keeps the rank of a group when a search narrows the list (BR3, AC5)", async () => {
        await createRankedGroups(RANK_SEVEN_GROUPS);
        const result = await get({ ...rankQuery, search: `${FG_PREFIX}RANK-G5-0` });
        expect(result.total).toBe(1);
        expect(rankByGroupName(result.items)).toEqual({ G5: 5 });
    });

    test("gives a row without a group no rank", async () => {
        await createRankedGroups([{ name: "A", sales: 500, members: 1 }]);
        await createFg("RANK-NOGROUP-0");
        const result = await get(rankQuery);
        expect(result.items.find((item) => item.sku === `${FG_PREFIX}RANK-NOGROUP-0`)?.forecast_group_rank).toBeNull();
        expect(result.items.find((item) => item.forecast_group?.name === "A")?.forecast_group_rank).toBe(1);
    });

    test("gives every Others tab row no rank", async () => {
        const groups = await createRankedGroups([{ name: "A", sales: 500, members: 1 }]);
        const others = await createFg("RANK-OTHERS-0");
        await prisma.item.update({ where: { id: others.id }, data: { is_others: true } });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: others.id, item_type: "FG" },
            data: { forecast_group_id: groups[0]!.group.id },
        });
        const result = await get({ ...rankQuery, is_others: true });
        expect(result.items.map((item) => item.sku)).toEqual([`${FG_PREFIX}RANK-OTHERS-0`]);
        expect(result.items.map((item) => item.forecast_group_rank)).toEqual([null]);
    });

    test("prints the group id, name, and rank of each row on the FG print (BR8, AC8)", async () => {
        const groups = await createRankedGroups([
            { name: "A", sales: 500, members: 1 },
            { name: "B", sales: 300, members: 1 },
            { name: "C", sales: 900, members: 1 },
        ]);
        await createFg("RANK-NOGROUP-0");
        const report = await reportRows({
            scope: "ALL",
            query: rankQuery,
            columns: ["fg_name", "forecast_group_id", "forecast_group_name", "forecast_group_rank"],
        }, "PRINT");
        expect(report.columns.map((column) => column.key)).toEqual(["fg_name", "forecast_group_id", "forecast_group_name", "forecast_group_rank"]);
        expect(report.columns.slice(1).map((column) => column.label)).toEqual(["Grup ID", "Grup", "Peringkat Grup"]);
        const byGroup = Object.fromEntries(report.rows.map((row) => [row.forecast_group_name ?? "NONE", row]));
        expect(byGroup.C).toMatchObject({ forecast_group_id: groups[2]!.group.id, forecast_group_name: "C", forecast_group_rank: 1 });
        expect(byGroup.A).toMatchObject({ forecast_group_id: groups[0]!.group.id, forecast_group_name: "A", forecast_group_rank: 2 });
        expect(byGroup.B).toMatchObject({ forecast_group_id: groups[1]!.group.id, forecast_group_name: "B", forecast_group_rank: 3 });
        expect(byGroup.NONE).toMatchObject({ forecast_group_id: null, forecast_group_name: null, forecast_group_rank: null });
    });

    test("prints only the requested columns when no group key is set (BR8)", async () => {
        await createRankedGroups([{ name: "A", sales: 500, members: 1 }]);
        const report = await reportRows({ scope: "ALL", query: rankQuery, columns: ["fg_name"] }, "PRINT");
        expect(report.columns.map((column) => column.key)).toEqual(["fg_name"]);
        expect(report.rows.length).toBeGreaterThan(0);
        expect(report.rows.every((row) => JSON.stringify(Object.keys(row)) === JSON.stringify(["fg_name"]))).toBe(true);
    });

    test("retains requested sorting within identical product partitions and for ungrouped FGs", async () => {
        const { b, sibling, a, ungrouped } = await createGroupSalesFixtures();
        const another = await createFg("GROUP-SALES-Z-UNGROUPED");
        const category = await prisma.itemCategory.create({
            data: {
                slug: "fc-svc-member-order-ungrouped",
                name: "PERFUME INTENSE",
            },
        });
        await prisma.item.update({
            where: { id: another.id },
            data: { category_id: category.id },
        });

        for (const sortOrder of ["asc", "desc"] as const) {
            const result = await get({
                ...groupSalesQuery,
                take: 25,
                sortBy: "sku",
                sortOrder,
            });
            expect(result.items.map((item) => item.sku)).toEqual(
                sortOrder === "asc"
                    ? [b.sku, sibling.sku, a.sku, ungrouped.sku, another.sku]
                    : [sibling.sku, b.sku, a.sku, another.sku, ungrouped.sku],
            );
        }
    });

    test("uses a constant number of database calls for one or many rows", async () => {
        await Promise.all([
            createFg("QUERY-CAP-1"),
            createFg("QUERY-CAP-2"),
            createFg("QUERY-CAP-3"),
        ]);
        const query = {
            search: `${FG_PREFIX}QUERY-CAP-`,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            page: 1,
            sortBy: "sku" as const,
            sortOrder: "asc" as const,
        };

        // Pin Outlet JSON storage off: a value leaked from a local .env adds the
        // optional outlet safety-stock settings read and makes the cap env-dependent.
        const previousOutletRoot = process.env.OUTLET_JSON_STORAGE_DIR;
        process.env.OUTLET_JSON_STORAGE_DIR = "";
        const oneRowDatabase = createCountingDatabase(prisma);
        const manyRowDatabase = createCountingDatabase(prisma);
        try {
            await getForecast(oneRowDatabase.db, { ...query, take: 1 });
            await getForecast(manyRowDatabase.db, { ...query, take: 25 });
        } finally {
            if (previousOutletRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
            else process.env.OUTLET_JSON_STORAGE_DIR = previousOutletRoot;
        }

        // Existing batched reads plus one whole-period status aggregate and one
        // finalized-membership read, and one group rank read (BR1); no per-FG reads.
        expect(oneRowDatabase.callCount()).toBe(11);
        expect(manyRowDatabase.callCount()).toBe(oneRowDatabase.callCount());
    });

    test("returns empty items when search matches no FG", async () => {
        const result = await get({
            search: `${FG_PREFIX}NOPE`, start_month: 1, start_year: 2026, horizon: 3,
            page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("sortBy=need_produce paginates from Forecast, not FinishGood — FGs never run() for the anchor period drop out", async () => {
        const withForecast = await createFg("NP1");
        const withoutForecast = await createFg("NP2");
        const channel = await createChannel("NP1");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: withForecast.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 50, created_by: ACTOR },
            });
        }
        await run({ item_id: withForecast.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);

        const result = await get({
            search: FG_PREFIX, start_month: 1, start_year: 2026, horizon: 1,
            page: 1, take: 25, sortBy: "need_produce", sortOrder: "desc",
        });
        expect(result.total).toBe(1);
        expect(result.items.map((d) => d.item_id)).toEqual([withForecast.id]);
        expect(result.items.some((d) => d.item_id === withoutForecast.id)).toBe(false);
    });

    test("sortBy=need_produce uses FG code then ID as stable tie-breakers across pages", async () => {
        const ids = [
            "00000000-0000-4000-8000-000000000104",
            "00000000-0000-4000-8000-000000000103",
            "00000000-0000-4000-8000-000000000102",
            "00000000-0000-4000-8000-000000000101",
        ];
        for (const [index, id] of ids.entries()) {
            await createFgItems([{ id, sku: `${FG_PREFIX}TIE-${index}`, name: `Forecast Tie ${index}` }]);
            await prisma.finishGoodForecastParam.create({ data: { item_id: id, item_type: "FG", z_value: 1.65, lead_time: 30 } });
            await prisma.forecast.create({
                data: {
                    item_id: id, item_type: "FG", month: 1, year: 2026, base_forecast: 0, final_forecast: 0, need_produce: 0,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
            });
        }

        const query = {
            search: `${FG_PREFIX}TIE-`,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            take: 2,
            sortBy: "need_produce" as const,
            sortOrder: "asc" as const,
        };
        const [page1, page2] = await Promise.all([
            get({ ...query, page: 1 }),
            get({ ...query, page: 2 }),
        ]);

        const pagedSkus = [...page1.items, ...page2.items].map((item) => item.sku);
        expect(new Set(pagedSkus).size).toBe(4);
        expect(pagedSkus).toEqual(ids.map((_, index) => `${FG_PREFIX}TIE-${index}`));
        // The same SKU order holds for the ids: the page names every item once.
        expect([...page1.items, ...page2.items].map((item) => item.item_id)).toEqual(ids);
    });

    test("applies status filtering before default code pagination", async () => {
        const draftFg = await createFg("STATUS-DRAFT");
        const adjustedFg = await createFg("STATUS-ADJUSTED");
        for (const [fg, status] of [[draftFg, "DRAFT"], [adjustedFg, "ADJUSTED"]] as const) {
            await prisma.forecast.create({
                data: {
                    item_id: fg.id, item_type: "FG", month: 1, year: 2026, status, base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
            });
        }

        const result = await get({
            search: FG_PREFIX, status: "DRAFT", start_month: 1, start_year: 2026,
            horizon: 1, page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });

        expect(result.total).toBe(1);
        expect(result.items.map((item) => item.item_id)).toEqual([draftFg.id]);
    });

    test("uses status only for anchor selection, not for the full horizon", async () => {
        const fg = await createFg("STATUS-HORIZON");
        await prisma.forecast.createMany({
            data: [
                {
                    item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT",
                    base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
                {
                    item_id: fg.id, item_type: "FG", month: 2, year: 2026, status: "ADJUSTED",
                    base_forecast: 20, final_forecast: 20,
                    forecast_for: forecastFor(2026, 2), generated_in: new Date(),
                },
                {
                    item_id: fg.id, item_type: "FG", month: 3, year: 2026, status: "FINALIZED",
                    base_forecast: 30, final_forecast: 30,
                    forecast_for: forecastFor(2026, 3), generated_in: new Date(),
                },
            ],
        });

        const result = await get({
            search: fg.sku, status: "DRAFT", start_month: 1, start_year: 2026,
            horizon: 3, page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });

        expect(result.total).toBe(1);
        expect(result.items[0]?.monthly_data.map((month) => ({
            status: month.status,
            final_forecast: month.final_forecast,
        }))).toEqual([
            { status: "DRAFT", final_forecast: 10 },
            { status: "ADJUSTED", final_forecast: 20 },
            { status: "FINALIZED", final_forecast: 30 },
        ]);
    });
});

describe("forecast.service.updateManual — FG Others", () => {
    test("creates an actionable Others period with direct-issuance reserve and propagates 11 safe DRAFT periods", async () => {
        const previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        const fg = await createFg("MANUAL-OTHERS");
        const channel = await createChannel("MANUAL-OTHERS");
        await prisma.item.update({
            where: { id: fg.id },
            data: { is_others: true },
        });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { safety_percentage: 25 },
        });

        try {
            await prisma.forecastSetting.upsert({
                where: { id: 1 },
                create: { id: 1, safety_window_months: 4, updated_by: ACTOR },
                update: { safety_window_months: 4, updated_by: ACTOR },
            });
            await prisma.itemIssuance.createMany({
                data: [
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 10, qty: 40, created_by: ACTOR },
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 11, qty: 60, created_by: ACTOR },
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 20, created_by: ACTOR },
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 80, created_by: ACTOR },
                ],
            });
            await setStock(fg.id, 30);
            await prisma.forecast.createMany({
                data: [
                    { item_id: fg.id, item_type: "FG", month: 3, year: 2026, status: "ADJUSTED", base_forecast: 7, final_forecast: 8, forecast_for: new Date("2026-03-01T00:00:00.000Z"), generated_in: new Date("2026-02-01T00:00:00.000Z") },
                    { item_id: fg.id, item_type: "FG", month: 4, year: 2026, status: "FINALIZED", base_forecast: 9, final_forecast: 10, forecast_for: new Date("2026-04-01T00:00:00.000Z"), generated_in: new Date("2026-03-01T00:00:00.000Z") },
                ],
            });

            await updateManual(
                { item_id: fg.id, month: 2, year: 2026, final_forecast: 100 },
                ACTOR,
            );

            const anchor = await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
            });
            expect(Number(anchor.base_forecast)).toBe(100);
            expect(Number(anchor.final_forecast)).toBe(100);
            expect(anchor.status).toBe("ADJUSTED");
            expect(anchor.is_actionable).toBe(true);
            expect(Number(anchor.need_produce)).toBe(70);

            const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
            });
            expect(Number(safety.safety_stock_quantity)).toBe(12.5);
            expect(Number(safety.safety_stock_ratio)).toBe(0);
            expect(Number(safety.need_produce)).toBe(70);

            const propagated = await prisma.forecast.findMany({
                where: {
                    item_id: fg.id, item_type: "FG",
                    OR: Array.from({ length: 11 }, (_, index) => {
                        const month = ((index + 2) % 12) + 1;
                        const year = 2026 + Math.floor((index + 2) / 12);
                        return { month, year };
                    }),
                },
                orderBy: [{ year: "asc" }, { month: "asc" }],
            });
            expect(propagated).toHaveLength(11);
            expect(propagated.find((row) => row.month === 3 && row.year === 2026)).toMatchObject({
                status: "ADJUSTED",
            });
            expect(propagated.find((row) => row.month === 4 && row.year === 2026)).toMatchObject({
                status: "FINALIZED",
            });
            const drafts = propagated.filter((row) => row.status === "DRAFT");
            expect(drafts).toHaveLength(9);
            expect(drafts.every((row) =>
                Number(row.base_forecast) === 100 &&
                Number(row.final_forecast) === 100 &&
                !row.is_actionable &&
                Number(row.need_produce) === 0,
            )).toBe(true);

            await updateManual(
                { item_id: fg.id, month: 2, year: 2026, final_forecast: 125 },
                ACTOR,
            );
            const repeated = await prisma.forecast.findMany({
                where: { item_id: fg.id, item_type: "FG", status: "DRAFT", year: { in: [2026, 2027] } },
            });
            expect(repeated).toHaveLength(9);
            expect(repeated.every((row) => Number(row.base_forecast) === 125 && Number(row.final_forecast) === 125)).toBe(true);
            expect(await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
            })).toMatchObject({ status: "ADJUSTED" });
            expect(Number((await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
            })).base_forecast)).toBe(7);

            const noHistoryFg = await createFg("MANUAL-OTHERS-NO-HISTORY");
            await prisma.item.update({
                where: { id: noHistoryFg.id },
                data: { is_others: true },
            });
            await prisma.finishGoodForecastParam.update({
                where: { item_id: noHistoryFg.id, item_type: "FG" },
                data: { safety_percentage: 25 },
            });
            await updateManual(
                { item_id: noHistoryFg.id, month: 2, year: 2026, final_forecast: 10 },
                ACTOR,
            );
            expect(Number((await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: noHistoryFg.id, month: 2, year: 2026 } },
            })).safety_stock_quantity)).toBe(0);
        } finally {
            if (previousSetting) {
                await prisma.forecastSetting.upsert({
                    where: { id: 1 },
                    create: previousSetting,
                    update: {
                        use_lead_time: previousSetting.use_lead_time,
                        forecast_method: previousSetting.forecast_method,
                        sales_history_months: previousSetting.sales_history_months,
                        safety_window_months: previousSetting.safety_window_months,
                        fg_forecast_active: previousSetting.fg_forecast_active,
                        auto_selection_metric: previousSetting.auto_selection_metric,
                        auto_mape_threshold: previousSetting.auto_mape_threshold,
                        use_size_calc_default: previousSetting.use_size_calc_default,
                        updated_by: previousSetting.updated_by,
                    },
                });
            } else {
                await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
            }
        }
    });

    test("waits for a concurrent finalization and never edits the finalized Others anchor", async () => {
        const fg = await createFg("MANUAL-OTHERS-FINALIZE-RACE");
        await prisma.item.update({
            where: { id: fg.id },
            data: { is_others: true },
        });
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 7,
                year: 2026,
                status: "DRAFT",
                is_actionable: true,
                base_forecast: 50,
                final_forecast: 50,
                need_produce: 10,
                forecast_for: new Date("2026-07-01T00:00:00.000Z"),
                generated_in: new Date("2026-06-01T00:00:00.000Z"),
            },
        });

        await expect(runWhileForecastLocked(
            { item_id: fg.id, month: 7, year: 2026 },
            () => updateManual(
                { item_id: fg.id, month: 7, year: 2026, final_forecast: 100 },
                ACTOR,
            ),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'FINALIZED' WHERE item_id = $1 AND month = $2 AND year = $3`,
                    [fg.id, 7, 2026],
                );
            },
        )).rejects.toThrow("finalize");

        const finalized = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 7, year: 2026 } },
        });
        expect(finalized.status).toBe("FINALIZED");
        expect(Number(finalized.base_forecast)).toBe(50);
        expect(Number(finalized.final_forecast)).toBe(50);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 7, year: 2026 } })).toBe(0);
    });
});

describe("forecast.service.updateOthersSafetyPercentage", () => {
    test("persists FG safety percentage and recomputes only non-finalized Others periods", async () => {
        const previousSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        const fg = await createFg("SAFETY-OTHERS");
        const regular = await createFg("SAFETY-REGULAR");
        const channel = await createChannel("SAFETY-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { safety_percentage: 20 },
        });

        try {
            await prisma.forecastSetting.upsert({
                where: { id: 1 },
                create: { id: 1, safety_window_months: 2, updated_by: ACTOR },
                update: { safety_window_months: 2, updated_by: ACTOR },
            });
            await prisma.itemIssuance.createMany({
                data: [
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 60, created_by: ACTOR },
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 3, qty: 20, created_by: ACTOR },
                    { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 4, qty: 40, created_by: ACTOR },
                ],
            });
            await setStock(fg.id, 30);
            // REJECT stock is not operational stock (ST-08); need_produce below still uses GOOD 30.
            await setStock(fg.id, 25, "REJECT");
            await prisma.forecast.createMany({
                data: [
                    { item_id: fg.id, item_type: "FG", month: 4, year: 2026, status: "ADJUSTED", is_actionable: true, base_forecast: 100, final_forecast: 100, need_produce: 0, forecast_for: new Date("2026-04-01T00:00:00.000Z"), generated_in: new Date("2026-03-01T00:00:00.000Z") },
                    { item_id: fg.id, item_type: "FG", month: 5, year: 2026, status: "DRAFT", is_actionable: false, base_forecast: 100, final_forecast: 100, need_produce: 0, forecast_for: new Date("2026-05-01T00:00:00.000Z"), generated_in: new Date("2026-04-01T00:00:00.000Z") },
                    { item_id: fg.id, item_type: "FG", month: 6, year: 2026, status: "FINALIZED", is_actionable: true, base_forecast: 120, final_forecast: 125, need_produce: 99, forecast_for: new Date("2026-06-01T00:00:00.000Z"), generated_in: new Date("2026-05-01T00:00:00.000Z") },
                    { item_id: regular.id, item_type: "FG", month: 4, year: 2026, status: "ADJUSTED", is_actionable: true, base_forecast: 50, final_forecast: 50, need_produce: 1, forecast_for: new Date("2026-04-01T00:00:00.000Z"), generated_in: new Date("2026-03-01T00:00:00.000Z") },
                ],
            });
            await prisma.fGSafetyStock.create({
                data: {
                    item_id: fg.id, item_type: "FG",
                    month: 6,
                    year: 2026,
                    mean_absolute_error: 3,
                    safety_stock_quantity: 4,
                    safety_stock_ratio: 5,
                    z_value_used: 1.65,
                    need_produce: 99,
                },
            });

            await updateOthersSafetyPercentage(
                { item_id: fg.id, safety_percentage: 40 },
                ACTOR,
            );

            expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({
                where: { item_id: fg.id, item_type: "FG" },
            })).safety_percentage)).toBe(40);
            const april = await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 4, year: 2026 } },
            });
            expect(Number(april.final_forecast)).toBe(100);
            expect(Number(april.need_produce)).toBe(70);
            expect(april.updated_by).toBe(ACTOR);
            const aprilSafety = await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 4, year: 2026 } },
            });
            expect(Number(aprilSafety.safety_stock_quantity)).toBe(16);
            expect(Number(aprilSafety.safety_stock_ratio)).toBe(0);

            const may = await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 5, year: 2026 } },
            });
            expect(Number(may.final_forecast)).toBe(100);
            expect(Number(may.need_produce)).toBe(0);
            expect(may.updated_by).toBe(ACTOR);
            const maySafety = await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 5, year: 2026 } },
            });
            expect(Number(maySafety.safety_stock_quantity)).toBe(12);

            const juneBefore = await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
            });
            const juneSafetyBefore = await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
            });
            await updateOthersSafetyPercentage(
                { item_id: fg.id, safety_percentage: 50 },
                ACTOR,
            );
            expect(await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
            })).toEqual(juneBefore);
            expect(await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
            })).toEqual(juneSafetyBefore);
            await expect(updateOthersSafetyPercentage(
                { item_id: regular.id, safety_percentage: 40 },
                ACTOR,
            )).rejects.toThrow();
        } finally {
            if (previousSetting) {
                await prisma.forecastSetting.upsert({
                    where: { id: 1 },
                    create: previousSetting,
                    update: {
                        use_lead_time: previousSetting.use_lead_time,
                        forecast_method: previousSetting.forecast_method,
                        sales_history_months: previousSetting.sales_history_months,
                        safety_window_months: previousSetting.safety_window_months,
                        fg_forecast_active: previousSetting.fg_forecast_active,
                        auto_selection_metric: previousSetting.auto_selection_metric,
                        auto_mape_threshold: previousSetting.auto_mape_threshold,
                        use_size_calc_default: previousSetting.use_size_calc_default,
                        updated_by: previousSetting.updated_by,
                    },
                });
            } else {
                await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
            }
        }
    });

    test("rolls back parameter and Forecast writes when safety-stock persistence fails", async () => {
        const fg = await createFg("SAFETY-OTHERS-ROLLBACK");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: { safety_percentage: 10 },
        });
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 8,
                year: 2026,
                status: "ADJUSTED",
                is_actionable: true,
                base_forecast: 40,
                final_forecast: 40,
                need_produce: 5,
                forecast_for: new Date("2026-08-01T00:00:00.000Z"),
                generated_in: new Date("2026-07-01T00:00:00.000Z"),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 8,
                year: 2026,
                mean_absolute_error: 1,
                safety_stock_quantity: 2,
                safety_stock_ratio: 3,
                z_value_used: 1.65,
                need_produce: 5,
            },
        });

        try {
            await prisma.$executeRaw`
                CREATE FUNCTION test_fail_others_safety_write() RETURNS TRIGGER AS $$
                BEGIN
                    RAISE EXCEPTION 'forced safety stock write failure';
                END;
                $$ LANGUAGE plpgsql
            `;
            await prisma.$executeRaw`
                CREATE TRIGGER test_fail_others_safety_write
                BEFORE INSERT OR UPDATE ON "fg_safety_stocks"
                FOR EACH ROW EXECUTE FUNCTION test_fail_others_safety_write()
            `;

            await expect(updateOthersSafetyPercentage(
                { item_id: fg.id, safety_percentage: 40 },
                ACTOR,
            )).rejects.toThrow("forced safety stock write failure");

            expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({
                where: { item_id: fg.id, item_type: "FG" },
            })).safety_percentage)).toBe(10);
            expect(Number((await prisma.forecast.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 8, year: 2026 } },
            })).need_produce)).toBe(5);
            expect(Number((await prisma.fGSafetyStock.findUniqueOrThrow({
                where: { item_id_month_year: { item_id: fg.id, month: 8, year: 2026 } },
            })).safety_stock_quantity)).toBe(2);
        } finally {
            await cleanupOthersSafetyFailureTrigger();
        }
    });
});

describe("forecast.service.detail", () => {
    test("throws NotFoundError when the FG doesn't exist", async () => {
        await expect(detail(crypto.randomUUID(), 1, 2026)).rejects.toThrow("FG tidak ditemukan");
    });

    test("throws NotFoundError when the FG exists but hasn't been run() for the period", async () => {
        const fg = await createFg("DT1");
        await expect(detail(fg.id, 1, 2026)).rejects.toThrow("belum di-run");
    });

    test("returns the full ResponseForecastDTO shape, not a raw Forecast row", async () => {
        const fg = await createFg("DT2");
        const channel = await createChannel("DT2");
        for (let i = 0; i < 12; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 1, qty: 80, created_by: ACTOR },
            });
        }
        await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 2, model_used: "AUTO" }, ACTOR);

        const result = await detail(fg.id, 1, 2026, 2);
        expect(result.item_id).toBe(fg.id);
        expect(result.sku).toBe(fg.sku);
        expect(result.name).toBe(fg.name);
        expect(result.monthly_data).toHaveLength(2);
        expect(result.safety_stock_summary).not.toBeNull();
        expect(typeof result.total_forecast).toBe("number");
    });

    test("does not expose a soft-deleted FG", async () => {
        const fg = await createFg("DT-DELETED");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        await expect(detail(fg.id, 1, 2026)).rejects.toThrow("FG tidak ditemukan / tidak aktif");
    });
});

const forecastFor = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

describe("forecast.service.updateManual", () => {
    test("throws ConflictError when the target period is FINALIZED", async () => {
        const fg = await createFg("MU1");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "FINALIZED", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await expect(
            updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");
    });

    test("throws NotFoundError when no row exists for the period", async () => {
        const fg = await createFg("MU2");
        await expect(
            updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("belum di-run");
    });

    test("stores final_forecast override directly without changing the engine base", async () => {
        const fg = await createFg("MU-DIRECT");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 120,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, mean_absolute_error: 10,
                safety_stock_quantity: 10, safety_stock_ratio: 10, z_value_used: 1.65,
            },
        });

        await updateManual({ item_id: fg.id, month: 1, year: 2026, final_forecast: 150 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.base_forecast)).toBe(100);
        expect(Number(row.final_forecast)).toBe(150);
        expect((await detail(fg.id, 1, 2026, 1)).monthly_data[0]?.final_forecast).toBe(150);
    });
});

describe("forecast.service.upsertSafetyRatio", () => {
    test("recalculates from the transaction's current forecast row", async () => {
        const fg = await createFg("SR-TX");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ item_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBe(105);
    });
});

describe("forecast.service.deleteByPeriod", () => {
    test("rolls back deletion when the durable audit insert fails", async () => {
        const fg = await createFg("AUDIT-ROLLBACK");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        await prisma.$executeRaw`
            CREATE FUNCTION test_block_forecast_reset_audit()
            RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.email = 'forecast.service@test.local' THEN
                    RAISE EXCEPTION 'blocked test forecast reset audit';
                END IF;
                RETURN NEW;
            END;
            $$`;
        await prisma.$executeRaw`
            CREATE TRIGGER test_block_forecast_reset_audit
            BEFORE INSERT ON "logging_activities"
            FOR EACH ROW EXECUTE FUNCTION test_block_forecast_reset_audit()`;

        await expect(
            deleteByPeriod({ month: 2, year: 2026 }, ACTOR),
        ).rejects.toThrow("blocked test forecast reset audit");
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(1);
    });

    test("deletes Forecast and FGSafetyStock rows atomically for a period", async () => {
        const fg = await createFg("DEL-PERIOD");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        const result = await deleteByPeriod({ month: 1, year: 2026 }, ACTOR);

        expect(result.skipped_count).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        expect(
            await prisma.loggingActivity.count({
                where: { email: ACTOR, description: { startsWith: "Forecast Delete Period:" } },
            }),
        ).toBe(1);
    });

    test("does not delete FINALIZED forecast or its safety stock for the same period", async () => {
        const fg = await createFg("DEL-FINAL");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 3, year: 2099, status: "FINALIZED",
                base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2099, 3), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 3, year: 2099, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        const result = await deleteByPeriod({ month: 3, year: 2099 }, ACTOR);

        expect(result.forecast).toBe(0);
        expect(result.safety_stock).toBe(0);
        expect(result.skipped_count).toBe(1);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, month: 3, year: 2099 } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 3, year: 2099 } })).toBe(1);
    });

    test("rolls back Forecast deletion when FGSafetyStock deletion fails", async () => {
        const fg = await createFg("ROLLBACK");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });

        try {
            await cleanupDeleteRollbackTrigger();
            await prisma.$executeRaw`
                CREATE FUNCTION test_block_forecast_safety_delete()
                RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM "items"
                        WHERE id = OLD.item_id AND sku LIKE 'FC-SVC-ROLLBACK%'
                    ) THEN
                        RAISE EXCEPTION 'blocked test safety-stock delete';
                    END IF;
                    RETURN OLD;
                END;
                $$
            `;
            await prisma.$executeRaw`
                CREATE TRIGGER test_block_forecast_safety_delete
                BEFORE DELETE ON "fg_safety_stocks"
                FOR EACH ROW EXECUTE FUNCTION test_block_forecast_safety_delete()
            `;

            await expect(deleteByPeriod({ month: 2, year: 2026 }, ACTOR)).rejects.toThrow("blocked test safety-stock delete");
            expect(await prisma.forecast.count({ where: { item_id: fg.id, month: 2, year: 2026 } })).toBe(1);
            expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 2, year: 2026 } })).toBe(1);
        } finally {
            await cleanupDeleteRollbackTrigger();
        }
    });
});

describe("forecast.service.finalize", () => {
    test("flips DRAFT/ADJUSTED rows to FINALIZED for a period", async () => {
        const fg1 = await createFg("FIN1");
        const fg2 = await createFg("FIN2");
        for (const fg of [fg1, fg2]) {
            await prisma.forecast.create({
                data: {
                    item_id: fg.id, item_type: "FG", month: 5, year: 2026, status: "DRAFT",
                    base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 5), generated_in: new Date(),
                },
            });
        }
        const result = await finalize({ month: 5, year: 2026 }, ACTOR);
        expect(result.count).toBe(2);
        const rows = await prisma.forecast.findMany({ where: { item_id: { in: [fg1.id, fg2.id] } } });
        expect(rows.every((r) => r.status === "FINALIZED")).toBe(true);
        expect(rows.every((r) => r.updated_by === ACTOR)).toBe(true);
    });
});

describe("forecast.service.resetByItem", () => {
    test("deletes forecast + safety stock rows for the active period forward", async () => {
        const fg = await createFg("RST1");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 6), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await resetByItem(fg.id, 6, 2026, ACTOR);
        expect(result).toEqual({ forecast: 1, safety_stock: 1, skipped_count: 0 });
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(
            await prisma.loggingActivity.count({
                where: { email: ACTOR, description: { startsWith: "Forecast Reset FG:" } },
            }),
        ).toBe(1);
    });

    test("does not delete a past period relative to the active month/year", async () => {
        const fg = await createFg("RST-PAST");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const result = await resetByItem(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, month: 1, year: 2026 } })).toBe(1);
    });

    test("does not delete a FINALIZED forecast or its safety stock in the active period", async () => {
        const fg = await createFg("RST-FINAL");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 6, year: 2026, status: "FINALIZED",
                base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 6), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await resetByItem(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(0);
        expect(result.safety_stock).toBe(0);
        expect(result.skipped_count).toBe(1);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(1);
    });

    test("deletes a future period relative to the active month/year", async () => {
        const fg = await createFg("RST-FUTURE");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2027, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2027, 1), generated_in: new Date(),
            },
        });

        const result = await resetByItem(fg.id, 6, 2026, ACTOR);

        expect(result.forecast).toBe(1);
        expect(result.skipped_count).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
    });
});

describe("forecast.service.bulkReset", () => {
    test("deletes resettable rows and reports selected FGs without a resettable row as skipped", async () => {
        const fg1 = await createFg("BULK1");
        const fg2 = await createFg("BULK2");
        const fg3 = await createFg("BULK3");
        await prisma.forecast.createMany({
            data: [
                {
                    item_id: fg1.id, item_type: "FG", month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 6), generated_in: new Date(),
                },
                {
                    item_id: fg2.id, item_type: "FG", month: 6, year: 2026, status: "FINALIZED",
                    base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 6), generated_in: new Date(),
                },
                {
                    item_id: fg3.id, item_type: "FG", month: 1, year: 2026, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(2026, 1), generated_in: new Date(),
                },
            ],
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg2.id, item_type: "FG", month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await bulkReset([fg1.id, fg2.id, fg3.id], 6, 2026, ACTOR);

        expect(result).toEqual({ forecast: 1, safety_stock: 0, skipped_count: 2 });
        expect(await prisma.forecast.count({ where: { item_id: fg1.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: fg2.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg2.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.forecast.count({ where: { item_id: fg3.id, item_type: "FG" } })).toBe(1);
        expect(
            await prisma.loggingActivity.count({
                where: { email: ACTOR, description: { startsWith: "Forecast Bulk Reset:" } },
            }),
        ).toBe(1);
    });

    test("deletes matching FGSafetyStock rows for every resettable forecast period", async () => {
        const fg = await createFg("BULKSS");
        for (const { month, year } of [{ month: 4, year: 2026 }, { month: 1, year: 2027 }]) {
            await prisma.forecast.create({
                data: {
                    item_id: fg.id, item_type: "FG", month, year, base_forecast: 1, final_forecast: 1,
                    forecast_for: forecastFor(year, month), generated_in: new Date(),
                },
            });
            await prisma.fGSafetyStock.create({
                data: {
                    item_id: fg.id, item_type: "FG", month, year, mean_absolute_error: 0,
                    safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
                },
            });
        }

        const result = await bulkReset([fg.id], 4, 2026, ACTOR);

        expect(result).toEqual({ forecast: 2, safety_stock: 2, skipped_count: 0 });
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
    });

    test("deduplicates requested FG ids when calculating skipped_count", async () => {
        const fg = await createFg("BULKDUP");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 8, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 8), generated_in: new Date(),
            },
        });

        const result = await bulkReset([fg.id, fg.id], 8, 2026, ACTOR);

        expect(result.skipped_count).toBe(0);
    });
});

describe("forecast.service.bulkResetOthers", () => {
    test("resets only Others rows from the requested period and preserves regular/finalized/history rows", async () => {
        const others = await createFg("BULK-OTHERS", { z_value: 1.65 });
        const regular = await createFg("BULK-REGULAR");
        await prisma.item.update({ where: { id: others.id }, data: { is_others: true } });
        const rows = [
            { item_id: others.id, item_type: "FG" as const, month: 5, year: 2026, status: "DRAFT" as const },
            { item_id: others.id, item_type: "FG" as const, month: 6, year: 2026, status: "DRAFT" as const },
            { item_id: others.id, item_type: "FG" as const, month: 7, year: 2026, status: "DRAFT" as const },
            { item_id: regular.id, item_type: "FG" as const, month: 6, year: 2026, status: "DRAFT" as const },
            { item_id: others.id, item_type: "FG" as const, month: 6, year: 2027, status: "FINALIZED" as const },
        ];
        await prisma.forecast.createMany({
            data: rows.map((row) => ({
                ...row,
                base_forecast: 1,
                final_forecast: 1,
                forecast_for: forecastFor(row.year, row.month),
                generated_in: new Date(),
            })),
        });
        await prisma.fGSafetyStock.createMany({
            data: rows.filter((row) => row.item_id === others.id && row.month >= 6).map((row) => ({
                item_id: row.item_id, item_type: "FG",
                month: row.month,
                year: row.year,
                mean_absolute_error: 0,
                safety_stock_quantity: 1,
                safety_stock_ratio: 0,
                z_value_used: 1.65,
            })),
        });

        const result = await bulkResetOthers([others.id, regular.id], 6, 2026, ACTOR);

        expect(result).toEqual({ forecast: 2, safety_stock: 2, skipped_count: 1 });
        expect(await prisma.forecast.findMany({ where: { item_id: others.id, item_type: "FG" }, orderBy: [{ year: "asc" }, { month: "asc" }] })).toHaveLength(2);
        expect(await prisma.forecast.count({ where: { item_id: regular.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: others.id, item_type: "FG" } })).toBe(1);
    });
});

describe("forecast.service — Mother Formula", () => {
    test("final_forecast = base * (1 + (ss% + add%)/100) for the actionable month", async () => {
        const fg = await createFg("MF1", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("MF1");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, month: 3, year: 2026 } });
        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        const expectedFinal =
            Number(row.base_forecast) * (1 + (Number(ss.safety_stock_ratio) + Number(row.additional_ratio ?? 0)) / 100);
        expect(Number(row.final_forecast)).toBeGreaterThan(0);
        expect(Number(row.final_forecast)).toBeCloseTo(expectedFinal, 0);
    });
});

describe("forecast.service — lead_time toggle", () => {
    let originalSetting: { use_lead_time: boolean } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    });

    afterEach(async () => {
        if (originalSetting) {
            await prisma.forecastSetting.update({
                where: { id: 1 }, data: { use_lead_time: originalSetting.use_lead_time },
            });
        } else {
            await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        }
    });

    test("use_lead_time=false makes the lead_time factor 1 (ss_qty = z * mae)", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: { use_lead_time: false },
        });
        const fg = await createFg("LT1", { z_value: 2, lead_time: 60 });
        const channel = await createChannel("LT1");
        for (let i = 0; i < 4; i++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: i + 9, qty: 50 + i * 10, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 3, qty: 90, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        expect(Number(ss.safety_stock_quantity)).toBeCloseTo(2 * Number(ss.mean_absolute_error), 1);
    });
});

describe("forecast settings service — updateGlobalSettings concurrent first-write race", () => {
    let originalSetting: {
        use_lead_time: boolean;
        sales_history_months: number;
        safety_window_months: number;
    } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
    });

    afterEach(async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        if (originalSetting) {
            await prisma.forecastSetting.create({
                data: {
                    id: 1,
                    use_lead_time: originalSetting.use_lead_time,
                    sales_history_months: originalSetting.sales_history_months,
                    safety_window_months: originalSetting.safety_window_months,
                },
            });
        }
    });

    test("both callers' complete values land from concurrent first write", async () => {
        const [a, b] = await Promise.all([
            updateGlobalSettings({ forecast_method: "MODEL", use_lead_time: true, sales_history_months: 3, safety_window_months: 4, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS }, "actor-a@test.local"),
            updateGlobalSettings({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 5, safety_window_months: 6, warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS }, "actor-b@test.local"),
        ]);
        expect(a.use_lead_time).toBe(true);
        expect(a.sales_history_months).toBe(3);
        expect(a.safety_window_months).toBe(4);
        expect(a.updated_by).toBe("actor-a@test.local");
        expect(b.use_lead_time).toBe(false);
        expect(b.sales_history_months).toBe(5);
        expect(b.safety_window_months).toBe(6);
        expect(b.updated_by).toBe("actor-b@test.local");
    });
});

describe("forecast.service — Mother Formula: safety stock applies to M1 (actionable) only", () => {
    test("safety_ratio + add_ss_ratio apply to M1; M2+ get additional_ratio only, no safety component", async () => {
        const fg = await createFg("MF-ALL", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("MF-ALL");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 3, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const rows = await prisma.forecast.findMany({
            where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" },
        });
        const ssRows = await prisma.fGSafetyStock.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });

        expect(rows).toHaveLength(3);
        expect(rows[0]!.is_actionable).toBe(true);
        expect(rows[1]!.is_actionable).toBe(false);
        expect(rows[2]!.is_actionable).toBe(false);
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i]!;
            const ss = ssRows[i]!;
            const ssRatio = Number(ss.safety_stock_ratio);
            const addSsRatio = Number(ss.additional_ratio);
            const manualRatio = Number(row.additional_ratio ?? 0);
            const expectedRatio = row.is_actionable ? ssRatio + addSsRatio + manualRatio : manualRatio;
            const expected = Number(row.base_forecast) * (1 + expectedRatio / 100);
            expect(Number(row.final_forecast)).toBeCloseTo(expected, 1);
            expect(Number(ss.additional_ratio)).toBe(0);
        }
    });
});

describe("forecast.service — need_produce stays in sync immediately after a mutation (fix #6/#7)", () => {
    async function seedActionable(suffix: string) {
        const fg = await createFg(suffix, { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel(suffix);
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });
        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        return fg;
    }

    test("updateManual (additional_ratio) immediately syncs need_produce on Forecast and an existing FGSafetyStock mirror — no rerun required", async () => {
        const fg = await seedActionable("NP-MU-RATIO");
        // Give this period a real FGSafetyStock row so the mirror-update path runs.
        await upsertSafetyRatio({ item_id: fg.id, month: 3, year: 2026, add_ss_ratio: 0 }, ACTOR);
        const before = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });

        await updateManual({ item_id: fg.id, month: 3, year: 2026, additional_ratio: 20 }, ACTOR);

        const forecastRow = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        const ssRow = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        const expectedNeedProduce = Math.max(0, Number(forecastRow.final_forecast) - 0);
        expect(Number(forecastRow.need_produce)).toBeCloseTo(expectedNeedProduce, 6);
        expect(Number(forecastRow.need_produce)).not.toBe(Number(before.need_produce));
        expect(Number(ssRow.need_produce)).toBeCloseTo(Number(forecastRow.need_produce), 6);

        const result = await detail(fg.id, 3, 2026, 1);
        expect(result.need_produce).toBeCloseTo(Number(forecastRow.need_produce), 6);
        expect(forecastRow.adjusted_at).not.toBeNull();
    });

    test("updateManual (direct final_forecast) immediately syncs need_produce from the stored value — Mother Formula is not re-run", async () => {
        const fg = await createFg("NP-MU-DIRECT");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100, trend: "DOWN",
                system_ratio: 12, additional_ratio: 7,
                adjusted_at: new Date("2020-01-01T00:00:00.000Z"),
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await updateManual({ item_id: fg.id, month: 1, year: 2026, final_forecast: 250 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBe(250);
        expect(Number(row.need_produce)).toBe(250);
        expect(row.trend).toBe("DOWN");
        expect(Number(row.base_forecast)).toBe(100);
        expect(Number(row.system_ratio)).toBe(12);
        expect(Number(row.additional_ratio)).toBe(7);
        expect(row.adjusted_at?.getTime()).toBeGreaterThan(
            new Date("2020-01-01T00:00:00.000Z").getTime(),
        );
    });

    test("upsertSafetyRatio immediately syncs need_produce identically on Forecast and FGSafetyStock", async () => {
        const fg = await seedActionable("NP-SR");
        const before = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });

        await upsertSafetyRatio({ item_id: fg.id, month: 3, year: 2026, add_ss_ratio: 25 }, ACTOR);

        const forecastRow = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        const ssRow = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(forecastRow.need_produce)).not.toBe(Number(before.need_produce));
        expect(Number(ssRow.need_produce)).toBeCloseTo(Number(forecastRow.need_produce), 6);
        expect(forecastRow.adjusted_at).not.toBeNull();
    });

    test("non-actionable month keeps need_produce at 0 through updateManual", async () => {
        const fg = await createFg("NP-NONACT2");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, status: "DRAFT", is_actionable: false,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        await updateManual({ item_id: fg.id, month: 2, year: 2026, additional_ratio: 50 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(row.need_produce)).toBe(0);
    });

    test("need_produce clamps to 0 when current stock already covers final_forecast", async () => {
        const fg = await createFg("NP-CLAMP");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await setStock(fg.id, 200);
        await updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 0 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.need_produce)).toBe(0);
    });

    test("updateManual on a period with no existing FGSafetyStock row never creates one while syncing need_produce", async () => {
        const fg = await createFg("NP-NO-SS2");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }, ACTOR);
        const count = await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 1, year: 2026 } });
        expect(count).toBe(0);
    });
});

describe("forecast.service — rerun refreshes base_forecast, preserves only user-owned ratios (fix #8)", () => {
    test("DRAFT rerun picks up the new engine candidate after issuance history changes", async () => {
        const fg = await createFg("RERUN-BASE1");
        const channel = await createChannel("RERUN-BASE1");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 100, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        const first = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });

        // Sharply shift the month right before the anchor — guaranteed to sit
        // inside any reasonable moving-average window on rerun.
        await prisma.itemIssuance.update({
            where: { item_id_channel_id_year_month: { item_id: fg.id, channel_id: channel.id, year: 2025, month: 12 } },
            data: { qty: 800 },
        });

        const second = await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(second.processed_record_count).toBeGreaterThan(0);

        const after = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(after.base_forecast)).not.toBeCloseTo(Number(first.base_forecast), 1);
    });

    test("ADJUSTED rerun refreshes base_forecast but preserves Forecast.additional_ratio and FGSafetyStock.additional_ratio", async () => {
        const fg = await createFg("RERUN-BASE2");
        const channel = await createChannel("RERUN-BASE2");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 100, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        await updateManual({ item_id: fg.id, month: 3, year: 2026, additional_ratio: 18 }, ACTOR);
        await upsertSafetyRatio({ item_id: fg.id, month: 3, year: 2026, add_ss_ratio: 7 }, ACTOR);

        const before = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(before.status).toBe("ADJUSTED");

        await prisma.itemIssuance.update({
            where: { item_id_channel_id_year_month: { item_id: fg.id, channel_id: channel.id, year: 2025, month: 12 } },
            data: { qty: 800 },
        });
        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const after = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        const afterSs = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(Number(after.base_forecast)).not.toBeCloseTo(Number(before.base_forecast), 1);
        expect(Number(after.additional_ratio)).toBe(18);
        expect(Number(afterSs.additional_ratio)).toBe(7);
    });

    test("rerun with a different model updates model_used and base_forecast together, not just metadata", async () => {
        const fg = await createFg("RERUN-MODEL");
        const channel = await createChannel("RERUN-MODEL");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m * 5, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 200, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        const first = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(first.model_used).toBe("SIMPLE_MOVING_AVERAGE");

        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "LINEAR_REGRESSION" }, ACTOR);
        const second = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 3, year: 2026 } },
        });
        expect(second.model_used).toBe("LINEAR_REGRESSION");
        expect(Number(second.base_forecast)).not.toBeCloseTo(Number(first.base_forecast), 1);
    });
});

describe("forecast.service — upsertSafetyRatio keeps manual additional_ratio (fix #2)", () => {
    test("manual additional_ratio is preserved in final when only %SAFETY changes", async () => {
        const fg = await createFg("SR-MANUAL");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 120, additional_ratio: 20,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ item_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.additional_ratio)).toBe(20);
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + (0 + 5 + 20) / 100), 6);
    });
});

describe("forecast.service — safety terms only enter the formula for the actionable (M1) row", () => {
    test("updateManual ignores an existing FGSafetyStock row on a non-actionable month", async () => {
        const fg = await createFg("MU-NONACT");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, is_actionable: false,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });
        // Simulates a row run() would have created for every period in the horizon.
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026,
                mean_absolute_error: 0, safety_stock_quantity: 0,
                safety_stock_ratio: 15, additional_ratio: 5, z_value_used: 1.65, need_produce: 0,
            },
        });

        await updateManual({ item_id: fg.id, month: 2, year: 2026, additional_ratio: 10 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + 10 / 100), 6);
    });

    test("upsertSafetyRatio does not fold safety terms into final_forecast on a non-actionable month", async () => {
        const fg = await createFg("SR-NONACT");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 2, year: 2026, is_actionable: false,
                base_forecast: 100, final_forecast: 100, additional_ratio: 10,
                forecast_for: forecastFor(2026, 2), generated_in: new Date(),
            },
        });

        await upsertSafetyRatio({ item_id: fg.id, month: 2, year: 2026, add_ss_ratio: 5 }, ACTOR);

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
        });
        const ss = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 2, year: 2026 } },
        });
        expect(Number(ss.additional_ratio)).toBe(5); // still persisted for audit/continuity
        expect(Number(row.final_forecast)).toBeCloseTo(100 * (1 + 10 / 100), 6); // but not folded in
    });
});

describe("forecast.service — updateManual must not write safety stock (fix #5)", () => {
    test("manual ratio update leaves no dangling FGSafetyStock row", async () => {
        const fg = await createFg("MU-NOSS");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        await updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 10 }, ACTOR);

        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, month: 1, year: 2026 } })).toBe(0);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(Number(row.additional_ratio)).toBe(10);
    });
});

describe("forecast.service — missing row preview applies SS only at actionable month (fix #3)", () => {
    test("month without a Forecast row yields a computed preview, SS term only on the anchor month", async () => {
        const fg = await createFg("MISSING");
        const channel = await createChannel("MISSING");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 100, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const result = await detail(fg.id, 1, 2026, 2);
        expect(result.monthly_data).toHaveLength(2);
        expect(result.monthly_data[0]?.final_forecast).not.toBeNull();
        const m2 = result.monthly_data[1]!;
        expect(m2.final_forecast).not.toBeNull();
        expect(m2.final_forecast).toBe(0);
    });

});

describe("forecast.service — FINALIZED lock", () => {
    test("rerun() against a FINALIZED period does not mutate safety stock", async () => {
        const fg = await createFg("FL1", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("FL1");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 5, qty: 120, created_by: ACTOR },
        });

        const first = await run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(first.processed_record_count).toBeGreaterThan(0);

        await prisma.forecast.updateMany({
            where: { item_id: fg.id, month: 6, year: 2026 },
            data: { status: "FINALIZED", updated_by: ACTOR },
        });

        const ssBefore = await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        const safetyBefore = Number(ssBefore.safety_stock_quantity);

        const second = await run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(second.processed_record_count).toBe(0);

        const ssAfter = await prisma.fGSafetyStock.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        expect(Number(ssAfter.safety_stock_quantity)).toBe(safetyBefore);
        expect(Number(ssAfter.mean_absolute_error)).toBe(Number(ssBefore.mean_absolute_error));
    });
});

describe("forecast.service — race matrix (Task 7d Step 5)", () => {
    let originalSetting: { use_lead_time: boolean } | null = null;

    beforeEach(async () => {
        originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    });

    afterEach(async () => {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        if (originalSetting) {
            await prisma.forecastSetting.create({ data: { id: 1, use_lead_time: originalSetting.use_lead_time } });
        }
    });

    async function seedRunnable(suffix: string, month: number, year: number) {
        const fg = await createFg(suffix);
        const channel = await createChannel(suffix);
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: year - 1, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        const anchor = month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: anchor.year, month: anchor.month, qty: 120, created_by: ACTOR },
        });
        return fg;
    }

    test("updateManual waits for a conflicting finalize transaction, then rejects the finalized row", async () => {
        const fg = await createFg("RACE-MF");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const operation = runWhileForecastLocked(
            { item_id: fg.id, month: 1, year: 2026 },
            () => updateManual({ item_id: fg.id, month: 1, year: 2026, additional_ratio: 15 }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'FINALIZED' WHERE item_id = $1 AND month = 1 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        await expect(operation).rejects.toThrow("sudah di-finalize");

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");
        expect(Number(row.additional_ratio ?? 0)).toBe(0);
    });

    test("finalize waits for a conflicting manual transaction, then finalizes its exact persisted result", async () => {
        const fg = await createFg("RACE-FM");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 1, year: 2026 },
            () => finalize({ month: 1, year: 2026 }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts"
                     SET status = 'ADJUSTED', additional_ratio = 15, final_forecast = 115
                     WHERE item_id = $1 AND month = 1 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result).toEqual({ count: 1 });

        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");
        expect(Number(row.additional_ratio)).toBe(15);
        expect(Number(row.final_forecast)).toBe(115);
    });

    test("upsertSafetyRatio waits for finalize and rolls back without creating an orphan safety row", async () => {
        const fg = await createFg("RACE-SF");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month: 1, year: 2026, status: "DRAFT", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });

        const operation = runWhileForecastLocked(
            { item_id: fg.id, month: 1, year: 2026 },
            () => upsertSafetyRatio({ item_id: fg.id, month: 1, year: 2026, add_ss_ratio: 5 }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'FINALIZED' WHERE item_id = $1 AND month = 1 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        await expect(operation).rejects.toThrow("sudah di-finalize");
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(row.status).toBe("FINALIZED");
        const ss = await prisma.fGSafetyStock.findUnique({
            where: { item_id_month_year: { item_id: fg.id, month: 1, year: 2026 } },
        });
        expect(ss).toBeNull();
    });

    test("run waits for a manual-ratio transaction and preserves the committed ratio", async () => {
        const fg = await seedRunnable("RACE-RM", 6, 2026);
        await run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 6, year: 2026 },
            () => run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'ADJUSTED', additional_ratio = 12 WHERE item_id = $1 AND month = 6 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result.processed_record_count).toBe(1);
        const row = await prisma.forecast.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
        });
        const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
        });
        expect(row.status).toBe("ADJUSTED");
        expect(Number(row.additional_ratio)).toBe(12);
        const expectedFinal = Math.round(
            Number(row.base_forecast) *
                (1 + (12 + Number(safety.safety_stock_ratio) + Number(safety.additional_ratio ?? 0)) / 100) *
                100,
        ) / 100;
        expect(Number(row.final_forecast)).toBe(expectedFinal);
    });

    test("run waits for a safety-ratio transaction and preserves the committed ratio", async () => {
        const fg = await seedRunnable("RACE-RS", 6, 2026);
        await run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 6, year: 2026 },
            () => run({ item_id: fg.id, start_month: 6, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "fg_safety_stocks" SET additional_ratio = 8 WHERE item_id = $1 AND month = 6 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result.processed_record_count).toBe(1);
        const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
            where: { item_id_month_year: { item_id: fg.id, month: 6, year: 2026 } },
        });
        expect(Number(safety.additional_ratio)).toBe(8);
    });

});

describe("forecast.service — system_ratio percentage point", () => {
    test("system_ratio = ((first_forecast - last_actual)/last_actual) * 100", async () => {
        const fg = await createFg("SYS1");
        const channel = await createChannel("SYS1");
        for (let m = 1; m <= 11; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 175, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 175, created_by: ACTOR },
        });
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 100, created_by: ACTOR },
        });

        await run({ item_id: fg.id, start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, month: 2, year: 2026 } });
        const firstForecast = Number(row.base_forecast);
        const lastActual = 100;
        const expected = ((firstForecast - lastActual) / lastActual) * 100;
        expect(Number(row.system_ratio)).toBeCloseTo(expected, 5);
    });

    test("targeted run rejects a system_ratio outside the Decimal(7,2) business bound", async () => {
        const fg = await createFg("SYS-OVERFLOW-TARGET");
        const channel = await createChannel("SYS-OVERFLOW-TARGET");
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 11, qty: 1_000_000, created_by: ACTOR },
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 1_000_000, created_by: ACTOR },
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 1, created_by: ACTOR },
            ],
        });

        await expect(
            run({ item_id: fg.id, start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR),
        ).rejects.toThrow(`System ratio item ${fg.sku} di luar batas -99999.99 sampai 99999.99`);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
    });

    test("global run skips an overflowing FG without rolling back a valid FG", async () => {
        const validFg = await createFg("SYS-GLOBAL-VALID");
        const overflowFg = await createFg("SYS-GLOBAL-OVERFLOW");
        const validChannel = await createChannel("SYS-GLOBAL-VALID");
        const overflowChannel = await createChannel("SYS-GLOBAL-OVERFLOW");
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: validFg.id, item_type: "FG", channel_id: validChannel.id, year: 2025, month: 11, qty: 100, created_by: ACTOR },
                { item_id: validFg.id, item_type: "FG", channel_id: validChannel.id, year: 2025, month: 12, qty: 100, created_by: ACTOR },
                { item_id: validFg.id, item_type: "FG", channel_id: validChannel.id, year: 2026, month: 1, qty: 100, created_by: ACTOR },
                { item_id: overflowFg.id, item_type: "FG", channel_id: overflowChannel.id, year: 2025, month: 11, qty: 1_000_000, created_by: ACTOR },
                { item_id: overflowFg.id, item_type: "FG", channel_id: overflowChannel.id, year: 2025, month: 12, qty: 1_000_000, created_by: ACTOR },
                { item_id: overflowFg.id, item_type: "FG", channel_id: overflowChannel.id, year: 2026, month: 1, qty: 1, created_by: ACTOR },
            ],
        });

        const result = await run(
            { start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
            ACTOR,
        );

        expect(result.processed_fg_count).toBeGreaterThanOrEqual(1);
        expect(result.skipped_items).toContain(overflowFg.sku);
        expect(result.skipped_details).toContainEqual({ sku: overflowFg.sku, reason: "SYSTEM_RATIO_OUT_OF_RANGE" });
        // L2: a skipped FG keeps its earlier forecast rows; the message says so.
        expect(result.message).toContain("forecast sebelumnya tetap dipakai");
        expect(await prisma.forecast.count({ where: { item_id: validFg.id, item_type: "FG" } })).toBe(1);
        expect(await prisma.forecast.count({ where: { item_id: overflowFg.id, item_type: "FG" } })).toBe(0);
    });
});

describe("forecast.service — anchor month boundary", () => {
    test("January start anchors to December of the previous year", async () => {
        const fg = await createFg("JAN1");
        const channel = await createChannel("JAN1");
        for (let m = 1; m <= 11; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 200, created_by: ACTOR },
        });

        const result = await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);
        expect(result.processed_record_count).toBe(1);
        expect(result.skipped_fg_count).toBe(0);
        expect((await detail(fg.id, 1, 2026, 1)).sales_history.slice(-3)).toEqual([
            { month: 10, year: 2025, actual_sales: 110 },
            { month: 11, year: 2025, actual_sales: 111 },
            { month: 12, year: 2025, actual_sales: 200 },
        ]);
    });

    test("skips an FG whose anchor (Dec of prev year) has zero issuance", async () => {
        const fg = await createFg("JAN0");
        const channel = await createChannel("JAN0");
        for (let m = 1; m <= 11; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100, created_by: ACTOR },
            });
        }

        await expect(
            run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance pada bulan anchor 12/2025");
    });
});

describe("forecast.service — channel summation", () => {
    test("sums issuance across multiple channels for the anchor and history", async () => {
        const fg = await createFg("CHSUM");
        const a = await createChannel("CHSUM_A");
        const b = await createChannel("CHSUM_B");
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: a.id, year: 2025, month: m, qty: 50, created_by: ACTOR } });
            await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: b.id, year: 2025, month: m, qty: 70, created_by: ACTOR } });
        }
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: a.id, year: 2026, month: 1, qty: 10, created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: b.id, year: 2026, month: 1, qty: 20, created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: a.id, year: 2026, month: 2, qty: 30, created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: b.id, year: 2026, month: 2, qty: 40, created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: a.id, year: 2026, month: 3, qty: 60, created_by: ACTOR } });
        await prisma.itemIssuance.create({ data: { item_id: fg.id, item_type: "FG", channel_id: b.id, year: 2026, month: 3, qty: 90, created_by: ACTOR } });

        const result = await run({ item_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        expect(result.processed_record_count).toBe(1);
        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, month: 4, year: 2026 } });
        expect(Number(row.base_forecast)).toBeGreaterThan(0);
        expect((await detail(fg.id, 4, 2026, 1)).sales_history.slice(-3)).toEqual([
            { month: 1, year: 2026, actual_sales: 30 },
            { month: 2, year: 2026, actual_sales: 70 },
            { month: 3, year: 2026, actual_sales: 150 },
        ]);
    });
});

describe("forecast.service — finalize unrelated-row isolation", () => {
    test("finalize only locks the targeted period, leaving other periods as-is", async () => {
        const fg = await createFg("ISO1");
        for (const [month, status] of [[3, "DRAFT"], [4, "DRAFT"], [5, "DRAFT"]] as const) {
            await prisma.forecast.create({
                data: {
                    item_id: fg.id, item_type: "FG", month, year: 2026, status, base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, month), generated_in: new Date(),
                },
            });
        }

        const result = await finalize({ month: 4, year: 2026 }, ACTOR);
        expect(result.count).toBe(1);

        const rows = await prisma.forecast.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
        expect(rows[0]?.status).toBe("DRAFT");
        expect(rows[1]?.status).toBe("FINALIZED");
        expect(rows[2]?.status).toBe("DRAFT");
    });
});

describe("forecast.service — reset vs finalize race (must not orphan safety stock)", () => {
    async function seedPair(suffix: string, month: number, year: number) {
        const fg = await createFg(`RACE-RS-${suffix}`);
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG", month, year, status: "DRAFT", is_actionable: true,
                base_forecast: 10, final_forecast: 10,
                forecast_for: forecastFor(year, month), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                item_id: fg.id, item_type: "FG", month, year, mean_absolute_error: 1,
                safety_stock_quantity: 1, safety_stock_ratio: 1, z_value_used: 1.65,
            },
        });
        return fg;
    }

    async function assertInvariant(fg: { id: string }, month: number, year: number) {
        const forecast = await prisma.forecast.findUnique({
            where: { item_id_month_year: { item_id: fg.id, month, year } },
        });
        const safety = await prisma.fGSafetyStock.findUnique({
            where: { item_id_month_year: { item_id: fg.id, month, year } },
        });
        if (forecast?.status === "FINALIZED") {
            expect(safety).not.toBeNull();
        } else if (forecast === null) {
            expect(safety).toBeNull();
        } else {
            expect(safety).not.toBeNull();
        }
    }

    test("deleteByPeriod waits for finalize and preserves the finalized row with its safety stock", async () => {
        const fg = await seedPair("DEL", 9, 2026);
        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 9, year: 2026 },
            () => deleteByPeriod({ month: 9, year: 2026 }, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'FINALIZED' WHERE item_id = $1 AND month = 9 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result).toEqual({ forecast: 0, safety_stock: 0, skipped_count: 1 });
        await assertInvariant(fg, 9, 2026);
    });

    test("finalize waits for resetByItem ordering and returns zero after the row is deleted", async () => {
        const fg = await seedPair("FG", 9, 2026);
        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 9, year: 2026 },
            () => finalize({ month: 9, year: 2026 }, ACTOR),
            async (holder) => {
                await holder.query(
                    `DELETE FROM "fg_safety_stocks" WHERE item_id = $1 AND month = 9 AND year = 2026`,
                    [fg.id],
                );
                await holder.query(
                    `DELETE FROM "forecasts" WHERE item_id = $1 AND month = 9 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result).toEqual({ count: 0 });
        await assertInvariant(fg, 9, 2026);
    });

    test("bulkReset waits for finalize and preserves the finalized row with its safety stock", async () => {
        const fg = await seedPair("BULK", 9, 2026);
        const result = await runWhileForecastLocked(
            { item_id: fg.id, month: 9, year: 2026 },
            () => bulkReset([fg.id], 9, 2026, ACTOR),
            async (holder) => {
                await holder.query(
                    `UPDATE "forecasts" SET status = 'FINALIZED' WHERE item_id = $1 AND month = 9 AND year = 2026`,
                    [fg.id],
                );
            },
        );
        expect(result).toEqual({ forecast: 0, safety_stock: 0, skipped_count: 1 });
        await assertInvariant(fg, 9, 2026);
    });
});

describe("forecast.service — global run commits per chunk (fix #3)", () => {
    const CHUNK_PREFIX = "FC-CHUNK-";

    async function cleanupChunk() {
        await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_count_forecast_insert ON "forecasts"`;
        await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_count_safety_insert ON "fg_safety_stocks"`;
        await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_count_bulk_insert()`;
        await prisma.$executeRaw`DROP TABLE IF EXISTS test_forecast_bulk_statement_count`;
        await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } });
        await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } });
        await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } });
        await prisma.item.deleteMany({ where: { sku: { startsWith: CHUNK_PREFIX } } });
    }

    beforeEach(cleanupChunk);
    afterEach(cleanupChunk);

    test("global run over 505 FGs commits across multiple chunks in one call", async () => {
        const channel = await prisma.issuanceChannel.create({
            data: { code: `${CHANNEL_PREFIX}CHUNK`, name: "Chunk Channel", created_by: ACTOR },
        });
        const count = 505;
        const fgs = Array.from({ length: count }, (_, i) => ({
            sku: `${CHUNK_PREFIX}${i}`,
            name: `Chunk ${i}`,
        }));
        await createFgItems(fgs);
        const created = await prisma.item.findMany({
            where: { sku: { startsWith: CHUNK_PREFIX } },
            select: { id: true },
        });
        await prisma.finishGoodForecastParam.createMany({
            data: created.map((fg) => ({ item_id: fg.id, item_type: "FG", z_value: 1.65, lead_time: 30 })),
        });
        // Anchor month = 12/2026 (start 1/2027). Seed issuance so every FG is runnable.
        await prisma.itemIssuance.createMany({
            data: created.map((fg) => ({
                item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 12, qty: 100, created_by: ACTOR,
            })),
        });

        await prisma.$executeRaw`
            CREATE TABLE test_forecast_bulk_statement_count (
                table_name text PRIMARY KEY,
                statement_count integer NOT NULL DEFAULT 0
            )`;
        await prisma.$executeRaw`
            INSERT INTO test_forecast_bulk_statement_count (table_name)
            VALUES ('forecasts'), ('fg_safety_stocks')`;
        await prisma.$executeRaw`
            CREATE FUNCTION test_count_bulk_insert() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                UPDATE test_forecast_bulk_statement_count
                SET statement_count = statement_count + 1
                WHERE table_name = TG_TABLE_NAME;
                RETURN NULL;
            END;
            $$`;
        await prisma.$executeRaw`
            CREATE TRIGGER test_count_forecast_insert
            AFTER INSERT ON "forecasts"
            FOR EACH STATEMENT EXECUTE FUNCTION test_count_bulk_insert()`;
        await prisma.$executeRaw`
            CREATE TRIGGER test_count_safety_insert
            AFTER INSERT ON "fg_safety_stocks"
            FOR EACH STATEMENT EXECUTE FUNCTION test_count_bulk_insert()`;

        const startedAt = performance.now();
        const result = await run(
            { start_month: 1, start_year: 2027, horizon: 4, model_used: "AUTO" },
            ACTOR,
        );
        const durationMs = performance.now() - startedAt;

        expect(result.processed_fg_count).toBe(count);
        expect(result.processed_record_count).toBe(count * 4);
        expect(await prisma.forecast.count({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } })).toBe(count * 4);
        expect(await prisma.fGSafetyStock.count({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } })).toBe(count * 4);
        const statementCounts = await prisma.$queryRaw<Array<{ table_name: string; statement_count: number }>>`
            SELECT table_name, statement_count
            FROM test_forecast_bulk_statement_count
            ORDER BY table_name`;
        expect(statementCounts).toEqual([
            { table_name: "fg_safety_stocks", statement_count: 2 },
            { table_name: "forecasts", statement_count: 2 },
        ]);
        console.info(`forecast global run: ${count} FGs in ${durationMs.toFixed(0)} ms`);
    });

    test("a failure after processing part of a later chunk reports only committed records", async () => {
        const channel = await prisma.issuanceChannel.create({
            data: { code: `${CHANNEL_PREFIX}CHUNKFAIL`, name: "ChunkFail Channel", created_by: ACTOR },
        });
        // 502 normal FGs. The first FG in chunk 2 succeeds inside the transaction,
        // then the second fails. Both must roll back and neither may enter the
        // committed counters reported by the error.
        const fgs = Array.from({ length: 502 }, (_, i) => ({
            sku: `${CHUNK_PREFIX}N${i}`,
            name: `Normal ${i}`,
        }));
        await createFgItems(fgs);
        const all = await prisma.item.findMany({
            where: { sku: { startsWith: CHUNK_PREFIX } },
            select: { id: true },
        });
        await prisma.finishGoodForecastParam.createMany({
            data: all.map((fg) => ({ item_id: fg.id, item_type: "FG", z_value: 1.65, lead_time: 30 })),
        });
        await prisma.itemIssuance.createMany({
            data: all.map((fg) => ({
                item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 12, qty: 100, created_by: ACTOR,
            })),
        });
        const sortedIds = [...all.map((f) => f.id)].sort();
        const failId = sortedIds[sortedIds.length - 1]!;

        await prisma.$executeRawUnsafe(`
            CREATE FUNCTION test_block_chunk2() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.item_id = '${failId}' THEN
                    RAISE EXCEPTION 'blocked chunk 2';
                END IF;
                RETURN NEW;
            END;
            $$`);
        await prisma.$executeRaw`
            CREATE TRIGGER test_block_chunk2 BEFORE INSERT ON "forecasts"
            FOR EACH ROW EXECUTE FUNCTION test_block_chunk2()`;

        try {
            await expect(
                run({ start_month: 1, start_year: 2027, horizon: 1, model_used: "AUTO" }, ACTOR),
            ).rejects.toThrow(/sudah tersimpan 500 record/);

            // Chunk 1 (500 FGs) committed and survives; chunk 2 (failing FG) rolled back.
            expect(await prisma.forecast.count({ where: { item: { sku: { startsWith: CHUNK_PREFIX } } } })).toBe(500);
            expect(await prisma.forecast.count({ where: { item_id: failId, item_type: "FG" } })).toBe(0);
            expect(await prisma.fGSafetyStock.count({ where: { item_id: failId, item_type: "FG" } })).toBe(0);
        } finally {
            await prisma.$executeRaw`DROP TRIGGER IF EXISTS test_block_chunk2 ON "forecasts"`;
            await prisma.$executeRaw`DROP FUNCTION IF EXISTS test_block_chunk2()`;
        }
    });
});

describe("forecast.service — default horizon is 4 (contract)", () => {
    const H_PREFIX = "FC-HZ-";
    async function cleanupHz() {
        await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: H_PREFIX } } } });
        await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: H_PREFIX } } } });
        await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: H_PREFIX } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: H_PREFIX } } } });
        await prisma.item.deleteMany({ where: { sku: { startsWith: H_PREFIX } } });
    }
    async function seedHz(suffix: string) {
        const fg = await createFg(`HZ${suffix}`);
        const channel = await createChannel(`HZ${suffix}`);
        for (let m = 1; m <= 12; m++) {
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ACTOR },
            });
        }
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 2, qty: 120, created_by: ACTOR },
        });
        return fg;
    }
    beforeEach(cleanupHz);
    afterEach(cleanupHz);

    test("run() without horizon processes exactly 4 periods", async () => {
        const fg = await seedHz("RUN");
        const result = await run({ item_id: fg.id, start_month: 3, start_year: 2026, model_used: "AUTO" }, ACTOR);
        expect(result.processed_record_count).toBe(4);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(4);
    });

    test("get() without horizon returns a 4-month window", async () => {
        const fg = await seedHz("GET");
        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 4, model_used: "AUTO" }, ACTOR);
        const result = await get({
            search: "HZGET", start_month: 3, start_year: 2026,
            page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });
        expect(result.items[0]?.monthly_data).toHaveLength(4);
    });

    test("get response exposes the persisted FG safety percentage", async () => {
        const fg = await seedHz("SAFETY-PERCENTAGE");
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: {
                safety_percentage: 17.5,
                distribution_percentage: 60.25,
                reference_distribution_percentage: 50.5,
            },
        });

        const result = await get({
            search: fg.sku ?? undefined,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
        });

        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.safety_percentage).toBe(17.5);
        expect(result.items[0]?.distribution_percentage).toBe(60.25);
        expect(result.items[0]?.reference_distribution_percentage).toBe(50.5);
        const item = result.items[0];
        if (!item) throw new Error("Expected a forecast item");
        expect(ResponseForecastSchema.parse(item)).toEqual(item);

        await run(
            { item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" },
            ACTOR,
        );
        const detailResult = await detail(fg.id, 1, 2026, 1);
        expect(detailResult.safety_percentage).toBe(17.5);
        expect(detailResult.distribution_percentage).toBe(60.25);
        expect(detailResult.reference_distribution_percentage).toBe(50.5);
        expect(ResponseForecastSchema.parse(detailResult)).toEqual(detailResult);
    });

    test("get response preserves a null Acuan percentage", async () => {
        const fg = await seedHz("NULL-ACUAN");
        await prisma.finishGoodForecastParam.update({
            where: { item_id: fg.id, item_type: "FG" },
            data: {
                safety_percentage: 0,
                distribution_percentage: 0,
                reference_distribution_percentage: null,
            },
        });

        const result = await get({
            search: fg.sku ?? undefined,
            start_month: 1,
            start_year: 2026,
            horizon: 1,
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
        });

        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.distribution_percentage).toBe(0);
        expect(result.items[0]?.reference_distribution_percentage).toBeNull();
        const item = result.items[0];
        if (!item) throw new Error("Expected a forecast item");
        expect(ResponseForecastSchema.parse(item)).toEqual(item);
    });

    test("detail() without horizon returns exactly 4 monthly_data entries", async () => {
        const fg = await seedHz("DET");
        await run({ item_id: fg.id, start_month: 3, start_year: 2026, horizon: 4, model_used: "AUTO" }, ACTOR);
        const result = await detail(fg.id, 3, 2026);
        expect(result.monthly_data).toHaveLength(4);
    });
});

describe("forecast.service — global run skip reason reflected in result message (fix #5)", () => {
    const O_PREFIX = "FC-OVR-";
    async function cleanupOvr() {
        await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: O_PREFIX } } } });
        await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: O_PREFIX } } } });
        await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: O_PREFIX } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: O_PREFIX } } } });
        await prisma.item.deleteMany({ where: { sku: { startsWith: O_PREFIX } } });
    }
    async function seedOverflow(suffix: string) {
        const fg = await createFgItemBySku(`${O_PREFIX}${suffix}`, `Overflow ${suffix}`);
        await prisma.finishGoodForecastParam.create({ data: { item_id: fg.id, item_type: "FG", z_value: 1.65, lead_time: 30 } });
        const channel = await createChannel(`OVR${suffix}`);
        // Anchor (1/2026) tiny so ratio explodes; history huge so engine forecasts huge.
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 11, qty: 1_000_000, created_by: ACTOR },
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2025, month: 12, qty: 1_000_000, created_by: ACTOR },
                { item_id: fg.id, item_type: "FG", channel_id: channel.id, year: 2026, month: 1, qty: 1, created_by: ACTOR },
            ],
        });
        return fg;
    }
    beforeEach(cleanupOvr);
    afterEach(cleanupOvr);

    test("global run with only overflow FGs completes with 0 processed and the system-ratio message, not the missing-issuance message", async () => {
        await seedOverflow("A");
        await seedOverflow("B");

        const result = await run(
            { start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
            ACTOR,
        );
        expect(result.message).toContain("system ratio di luar batas");
        expect(result.message).not.toContain("Tidak ada data issuance");
        expect(result.processed_fg_count).toBe(0);
        expect(result.skipped_fg_count).toBe(2);
    });

    test("global run with anchor issuance but mixed overflow still reports the ratio message", async () => {
        await seedOverflow("C");
        const result = await run(
            { start_month: 2, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" },
            ACTOR,
        );
        expect(result.message).toContain("system ratio di luar batas");
        expect(result.processed_fg_count).toBe(0);
    });
});

describe("forecast.service — sales_history period and value semantics", () => {
    const S_PREFIX = "FC-SH-";
    async function cleanupSh() {
        await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: S_PREFIX } } } });
        await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: S_PREFIX } } } });
        await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: S_PREFIX } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: S_PREFIX } } } });
        await prisma.item.deleteMany({ where: { sku: { startsWith: S_PREFIX } } });
    }
    async function seedSh(
        suffix: string,
        history: Array<{ month: number; year: number; qty: number }> = [
            { month: 1, year: 2026, qty: 100 },
        ],
    ) {
        const fg = await createFgItemBySku(`${S_PREFIX}${suffix}`, `SH ${suffix}`);
        await prisma.finishGoodForecastParam.create({ data: { item_id: fg.id, item_type: "FG", z_value: 1.65, lead_time: 30 } });
        const channel = await createChannel(`SH${suffix}`);
        await prisma.itemIssuance.createMany({
            data: history.map(({ month, year, qty }) => ({
                item_id: fg.id, item_type: "FG", channel_id: channel.id, month, year, qty, created_by: ACTOR,
            })),
        });
        return fg;
    }
    beforeEach(cleanupSh);
    afterEach(cleanupSh);

    // The screen read returns 13 months (M−13 to M−1) for the display filter and MoM; the last three are checked here.
    test("detail() ends the Sales History at the month before the February 2026 forecast", async () => {
        const fg = await seedSh("DET", [
            { month: 11, year: 2025, qty: 11 },
            { month: 12, year: 2025, qty: 12 },
            { month: 1, year: 2026, qty: 13 },
        ]);
        await run({ item_id: fg.id, start_month: 2, start_year: 2026, horizon: 4, model_used: "AUTO" }, ACTOR);
        const result = await detail(fg.id, 2, 2026);
        expect(result.sales_history).toHaveLength(13);
        expect(result.sales_history[0]).toEqual({ month: 1, year: 2025, actual_sales: 0 });
        expect(result.sales_history.slice(-3)).toEqual([
            { month: 11, year: 2025, actual_sales: 11 },
            { month: 12, year: 2025, actual_sales: 12 },
            { month: 1, year: 2026, actual_sales: 13 },
        ]);
    });

    test("detail() keeps the same three-period sales history across requested horizons", async () => {
        const fg = await seedSh("HORIZON", [
            { month: 11, year: 2025, qty: 31 },
            { month: 12, year: 2025, qty: 32 },
            { month: 1, year: 2026, qty: 33 },
        ]);
        await prisma.forecast.createMany({
            data: Array.from({ length: 4 }, (_, index) => ({
                item_id: fg.id, item_type: "FG",
                month: 2 + index,
                year: 2026,
                base_forecast: 100,
                final_forecast: 100,
                forecast_for: forecastFor(2026, 2 + index),
                generated_in: new Date(),
            })),
        });

        const horizonOne = await detail(fg.id, 2, 2026, 1);
        const horizonFour = await detail(fg.id, 2, 2026, 4);
        const expectedSalesHistory = [
            { month: 11, year: 2025, actual_sales: 31 },
            { month: 12, year: 2025, actual_sales: 32 },
            { month: 1, year: 2026, actual_sales: 33 },
        ];

        expect(horizonOne.monthly_data).toHaveLength(1);
        expect(horizonFour.monthly_data).toHaveLength(4);
        expect(horizonOne.sales_history.slice(-3)).toEqual(expectedSalesHistory);
        expect(horizonFour.sales_history).toEqual(horizonOne.sales_history);
    });

    test("zero-fills only missing history months and preserves the present month", async () => {
        const fg = await seedSh("ZERO");
        await run({ item_id: fg.id, start_month: 2, start_year: 2026, horizon: 4, model_used: "AUTO" }, ACTOR);
        const result = await get({
            search: fg.sku, start_month: 2, start_year: 2026,
            page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });
        expect(result.items[0]?.sales_history.slice(-3)).toEqual([
            { month: 11, year: 2025, actual_sales: 0 },
            { month: 12, year: 2025, actual_sales: 0 },
            { month: 1, year: 2026, actual_sales: 100 },
        ]);
    });

    test("get() and detail() expose identical sales_history semantics", async () => {
        const fg = await seedSh("SAME", [
            { month: 11, year: 2025, qty: 21 },
            { month: 1, year: 2026, qty: 23 },
        ]);
        await run({ item_id: fg.id, start_month: 2, start_year: 2026, horizon: 4, model_used: "AUTO" }, ACTOR);

        const detailResult = await detail(fg.id, 2, 2026);
        const listResult = await get({
            search: fg.sku, start_month: 2, start_year: 2026,
            page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });

        expect(listResult.items).toHaveLength(1);
        expect(detailResult.sales_history.slice(-3)).toEqual([
            { month: 11, year: 2025, actual_sales: 21 },
            { month: 12, year: 2025, actual_sales: 0 },
            { month: 1, year: 2026, actual_sales: 23 },
        ]);
        expect(listResult.items[0]?.sales_history).toEqual(detailResult.sales_history);
    });

    test("the screen read ignores sales_history_months; the report read keeps the configured window", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, sales_history_months: 2, updated_by: null },
            update: { sales_history_months: 2, updated_by: null },
        });
        try {
            const fg = await seedSh("WIN", [
                { month: 10, year: 2025, qty: 10 },
                { month: 11, year: 2025, qty: 11 },
                { month: 12, year: 2025, qty: 12 },
            ]);
            await run({ item_id: fg.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);
            const result = await detail(fg.id, 1, 2026);
            expect(result.sales_history).toHaveLength(13);
            expect(result.sales_history.slice(-3)).toEqual([
                { month: 10, year: 2025, actual_sales: 10 },
                { month: 11, year: 2025, actual_sales: 11 },
                { month: 12, year: 2025, actual_sales: 12 },
            ]);
            const report = await getForecast(prisma, { search: fg.sku, start_month: 1, start_year: 2026, horizon: 1 }, undefined, { maxRows: 50_000 });
            expect(report.items[0]?.sales_history).toEqual([
                { month: 11, year: 2025, actual_sales: 11 },
                { month: 12, year: 2025, actual_sales: 12 },
            ]);
        } finally {
            await prisma.forecastSetting.upsert({
                where: { id: 1 },
                create: { id: 1, sales_history_months: 3, updated_by: null },
                update: { sales_history_months: 3, updated_by: null },
            });
        }
    });
});

describe("forecast.service — only ACTIVE FG items are eligible", () => {
    test("targeted run rejects a DISCONTINUE FG", async () => {
        const fg = await createFg("ELIG-RUN-DISCONTINUE");
        await prisma.item.update({
            where: { id: fg.id },
            data: { status: "DISCONTINUE" },
        });

        await expect(
            run(
                {
                    item_id: fg.id,
                    start_month: 3,
                    start_year: 2026,
                    horizon: 1,
                    model_used: "AUTO",
                },
                ACTOR,
            ),
        ).rejects.toThrow("FG tidak ditemukan / tidak aktif");
    });

    test("global run never creates forecast rows for a DISCONTINUE FG", async () => {
        const fg = await createFg("ELIG-GLOBAL-DISCONTINUE");
        const activeFg = await createFg("ELIG-GLOBAL-ACTIVE");
        const channel = await createChannel("ELIG-GLOBAL-DISCONTINUE");
        await prisma.item.update({
            where: { id: fg.id },
            data: { status: "DISCONTINUE" },
        });
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id, item_type: "FG",
                channel_id: channel.id,
                year: 2026,
                month: 2,
                qty: 100,
                created_by: ACTOR,
            },
        });
        await prisma.itemIssuance.create({
            data: {
                item_id: activeFg.id, item_type: "FG",
                channel_id: channel.id,
                year: 2026,
                month: 2,
                qty: 100,
                created_by: ACTOR,
            },
        });

        await run(
            {
                start_month: 3,
                start_year: 2026,
                horizon: 1,
                model_used: "AUTO",
            },
            ACTOR,
        );

        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: activeFg.id, item_type: "FG" } })).toBe(1);
    });

    test("global run skips and accounts for an FG made PENDING after the candidate read", async () => {
        const racedFg = await createFg("ELIG-RACE-GLOBAL");
        const activeFg = await createFg("ELIG-RACE-ACTIVE");
        const channel = await createChannel("ELIG-RACE-GLOBAL");
        await prisma.itemIssuance.createMany({
            data: [racedFg, activeFg].map((fg) => ({
                item_id: fg.id, item_type: "FG",
                channel_id: channel.id,
                year: 2026,
                month: 2,
                qty: 100,
                created_by: ACTOR,
            })),
        });

        const result = await runWhileFinishGoodLocked(
            racedFg.id,
            () => run(
                {
                    start_month: 3,
                    start_year: 2026,
                    horizon: 1,
                    model_used: "AUTO",
                },
                ACTOR,
            ),
            async (holder) => {
                await holder.query(
                    `UPDATE "items" SET status = 'DISCONTINUE' WHERE id = $1`,
                    [racedFg.id],
                );
            },
        );

        expect(result.processed_fg_count).toBe(1);
        expect(result.processed_record_count).toBe(1);
        expect(result.skipped_fg_count).toBe(1);
        expect(result.skipped_items).toEqual([racedFg.sku]);
        expect(await prisma.forecast.count({ where: { item_id: racedFg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: racedFg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.forecast.count({ where: { item_id: activeFg.id, item_type: "FG" } })).toBe(1);
    });

    test("targeted run rejects an FG deleted after the candidate read", async () => {
        const fg = await createFg("ELIG-RACE-TARGETED");
        const channel = await createChannel("ELIG-RACE-TARGETED");
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id, item_type: "FG",
                channel_id: channel.id,
                year: 2026,
                month: 2,
                qty: 100,
                created_by: ACTOR,
            },
        });

        await expect(runWhileFinishGoodLocked(
            fg.id,
            () => run(
                {
                    item_id: fg.id,
                    start_month: 3,
                    start_year: 2026,
                    horizon: 1,
                    model_used: "AUTO",
                },
                ACTOR,
            ),
            async (holder) => {
                await holder.query(
                    `UPDATE "items" SET deleted_at = now() WHERE id = $1`,
                    [fg.id],
                );
            },
        )).rejects.toThrow("FG tidak ditemukan / tidak aktif");

        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
    });

    test("get() excludes a DISCONTINUE FG even when it already has forecast rows", async () => {
        const fg = await createFg("ELIG-LIST");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 3,
                year: 2026,
                base_forecast: 10,
                final_forecast: 10,
                forecast_for: forecastFor(2026, 3),
                generated_in: new Date(),
            },
        });
        await prisma.item.update({
            where: { id: fg.id },
            data: { status: "DISCONTINUE" },
        });

        const result = await get({
            search: fg.sku,
            start_month: 3,
            start_year: 2026,
            page: 1,
            take: 25,
        });

        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(0);
    });

    test("detail() rejects a DISCONTINUE FG even when it already has forecast rows", async () => {
        const fg = await createFg("ELIG-DETAIL");
        await prisma.forecast.create({
            data: {
                item_id: fg.id, item_type: "FG",
                month: 3,
                year: 2026,
                base_forecast: 10,
                final_forecast: 10,
                forecast_for: forecastFor(2026, 3),
                generated_in: new Date(),
            },
        });
        await prisma.item.update({
            where: { id: fg.id },
            data: { status: "DISCONTINUE" },
        });

        await expect(detail(fg.id, 3, 2026)).rejects.toThrow(
            "FG tidak ditemukan / tidak aktif",
        );
    });
    // L234: "targeted run accepts FAVOURITE FGs" proved that the old FG status FAVOURITE was eligible. An FG item has the
    // statuses ACTIVE, NEW_LAUNCHING, and DISCONTINUE; only ACTIVE runs (BR1, AC1), tested in forecast.run.items.test.ts.
});

describe("forecast.service — read-time Need Produce and stock allocation", () => {
    const STK_PREFIX = "FC-STK-";
    const GROSS = [500, 300, 200, 500];

    async function cleanupStk() {
        await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: STK_PREFIX } } } });
        await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: STK_PREFIX } } } });
        await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: STK_PREFIX } } } });
        await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: STK_PREFIX } } } });
        await prisma.item.deleteMany({ where: { sku: { startsWith: STK_PREFIX } } });
    }
    beforeEach(cleanupStk);
    afterEach(cleanupStk);

    async function seedGrossSeries(stock: number) {
        const fg = await createFgItemBySku(`${STK_PREFIX}ALLOC`, "Stock allocation");
        await prisma.finishGoodForecastParam.create({
            data: { item_id: fg.id, item_type: "FG", z_value: 1.65, lead_time: 30 },
        });
        await setStock(fg.id, stock);
        await prisma.forecast.createMany({
            data: GROSS.map((gross, index) => ({
                item_id: fg.id, item_type: "FG",
                month: index + 1,
                year: 2026,
                base_forecast: new Prisma.Decimal(gross),
                final_forecast: new Prisma.Decimal(gross),
                is_actionable: index === 0,
                need_produce: new Prisma.Decimal(0),
                forecast_for: new Date("2026-01-01T00:00:00.000Z"),
                generated_in: new Date("2026-01-01T00:00:00.000Z"),
            })),
        });
        return fg;
    }

    test("list projects gross, allocation, surplus and coverage from the anchor-month stock count", async () => {
        const fg = await seedGrossSeries(1500);
        const result = await get({
            search: fg.sku ?? undefined,
            start_month: 1,
            start_year: 2026,
            horizon: 4,
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
        });

        expect(result.items).toHaveLength(1);
        const item = result.items[0]!;
        expect(item.monthly_data.map((m) => m.gross_forecast)).toEqual(GROSS);
        expect(item.monthly_data.map((m) => m.final_forecast)).toEqual([0, 0, 0, 0]);
        expect(item.need_produce).toBe(0);
        expect(item.stock_surplus).toBe(1000);
        expect(item.stock_covered_until).toEqual({ month: 4, year: 2026 });
        expect(item.current_stock).toBe(1500);
        expect(ResponseForecastSchema.parse(item)).toEqual(item);
    });

    // L234: the old test proved GOOD fg_stocks rows of the anchor month at every location, REJECT excluded (ST-08).
    // S8 reads the live balance (BR3, ADR 0023); outlets and the month rows are covered by forecast.stock.shared.test.ts.
    test("current stock is the live GOOD balance; a REJECT balance does not count (BR3, ST-08)", async () => {
        const fg = await seedGrossSeries(1500);
        await setStock(fg.id, 400, "REJECT");
        const result = await get({
            search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 4, page: 1, take: 25, sortBy: "sku", sortOrder: "asc",
        });
        expect(result.items[0]!.current_stock).toBe(1500);
    });

    test("detail projects the same allocation and Need Produce", async () => {
        const fg = await seedGrossSeries(300);
        const detailResult = await detail(fg.id, 1, 2026, 4);
        expect(detailResult.monthly_data.map((m) => m.final_forecast)).toEqual([200, 300, 200, 500]);
        expect(detailResult.need_produce).toBe(200);
        expect(detailResult.stock_surplus).toBe(0);
        expect(detailResult.stock_covered_until).toBeNull();
        expect(ResponseForecastSchema.parse(detailResult)).toEqual(detailResult);
    });

    test("CSV preserves historical Percentage gross/model and allocated final with RFC 4180 escaping", async () => {
        const fg = await seedGrossSeries(1500);
        const name = 'Stock, "Citrus"\r\nAllocation';
        await prisma.item.update({ where: { id: fg.id }, data: { name } });
        await prisma.forecast.updateMany({ where: { item_id: fg.id, item_type: "FG" }, data: { model_used: "PERCENTAGE", status: "FINALIZED", final_forecast: 0 } });
        const bytes = await exportCsv({ search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 4 });
        expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        expect(bytes.toString("utf8")).toContain("\r\n");
        const records: Array<Record<string, string>> = parse(bytes, { bom: true, columns: true });
        expect(records).toHaveLength(4);
        expect(records.map((row) => Number(row.GROSS_FORECAST))).toEqual(GROSS);
        expect(records.map((row) => Number(row.FINAL_FORECAST))).toEqual([0, 0, 0, 0]);
        for (const row of records) {
            expect(row.NAME).toBe(name);
            expect(row.MODEL_USED).toBe("PERCENTAGE");
            expect(row.STATUS).toBe("FINALIZED");
            expect(row.NEED_PRODUCE).toBe("0");
            expect(row.KETERANGAN_PRODUKSI).toBe("STOK CUKUP - SISA 1.000 (s/d Apr'26)");
        }
    });

    test("Pure chooses MODEL adjusted final and PERCENTAGE base even for historical net rows", async () => {
        const fg = await seedGrossSeries(300);
        const query = { search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 4, export_mode: "PURE" as const };
        await prisma.forecast.updateMany({ where: { item_id: fg.id, item_type: "FG", month: 1 }, data: { final_forecast: 600, status: "ADJUSTED" } });
        const model: Array<Record<string, string>> = parse(await exportCsv(query), { bom: true, columns: true });
        expect(model[0]?.BASE_FORECAST).toBe("500");
        expect(model[0]?.PURE_FORECAST).toBe("600");
        await prisma.forecast.updateMany({ where: { item_id: fg.id, item_type: "FG" }, data: { model_used: "PERCENTAGE", final_forecast: 0, status: "FINALIZED" } });
        const percentage: Array<Record<string, string>> = parse(await exportCsv(query), { bom: true, columns: true });
        expect(percentage.map((row) => Number(row.PURE_FORECAST))).toEqual(GROSS);
    });

    test("Pure CSV uses pre-stock quantities in both projections and omits production fields", async () => {
        const fg = await seedGrossSeries(300);
        const query = { search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 4 };
        const pure = await exportCsv({ ...query, export_mode: "PURE" });
        const records: Array<Record<string, string>> = parse(pure, { bom: true, columns: true });
        expect(records.map((row) => row.PURE_FORECAST)).toEqual(GROSS.map(String));
        expect(Object.keys(records[0]!)).not.toContain("NEED_PRODUCE");
        expect(Object.keys(records[0]!)).not.toContain("RECOMMENDATION_QUANTITY");
        expect(Object.keys(records[0]!)).not.toContain("FINAL_FORECAST");
        const report = await exportCsv({ ...query, export_mode: "PURE", export_columns: "fg_code,forecast-values,total_forecast,need_produce" });
        const reportRows: Array<Record<string, string>> = parse(report, { bom: true, columns: true });
        expect(reportRows[0]?.["FC Jan 2026"]).toBe("500");
        expect(reportRows[0]?.["TOTAL FORECAST"]).toBe("1500");
        expect(Object.keys(reportRows[0]!)).not.toContain("NEED PRODUCE");
        const display = await exportCsv({ ...query, export_mode: "DISPLAY", export_columns: "forecast-values,need_produce" });
        const displayRows: Array<Record<string, string>> = parse(display, { bom: true, columns: true });
        expect(displayRows[0]?.["FC Jan 2026"]).toBe("200");
        expect(displayRows[0]?.["NEED PRODUCE"]).toBe("200");
        await expect(exportCsv({ ...query, export_mode: "PURE", export_columns: "need_produce" })).rejects.toThrow("Pilih minimal satu kolom selain Need Produce");
    });

    test("CSV rounds every numeric column in Pure and Display without changing stored precision", async () => {
        const fg = await seedGrossSeries(300);
        await prisma.forecast.updateMany({ where: { item_id: fg.id, item_type: "FG", month: 1 }, data: { base_forecast: 500.49, final_forecast: 600.5, mape: 2.55 } });
        await prisma.finishGoodForecastParam.update({ where: { item_id: fg.id, item_type: "FG" }, data: { distribution_percentage: 25.75, reference_distribution_percentage: 52.6, safety_percentage: 12.4 } });
        for (const export_mode of ["PURE", "DISPLAY"] as const) {
            const query = { search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 1, export_mode };
            const records: Array<Record<string, string>> = parse(await exportCsv(query), { bom: true, columns: true });
            expect(records[0]?.BASE_FORECAST).toBe("500");
            expect(records[0]?.GROSS_FORECAST).toBe("601");
            expect(records[0]?.[export_mode === "PURE" ? "PURE_FORECAST" : "FINAL_FORECAST"]).toBe(export_mode === "PURE" ? "601" : "301");
            const report: Array<Record<string, string>> = parse(await exportCsv({ ...query, export_columns: "distribution_percentage,reference_distribution_percentage,safety_percentage,forecast-values,total_forecast,mape" }), { bom: true, columns: true });
            expect(report[0]?.["% EDAR"]).toBe("26");
            expect(report[0]?.["% ACUAN"]).toBe("53");
            expect(report[0]?.["% SAFETY"]).toBe("12");
            expect(report[0]?.MAPE).toBe("3");
            expect(Object.values(report[0]!)).toEqual(expect.arrayContaining([export_mode === "PURE" ? "601" : "301"]));
            expect(Object.values(report[0]!).every((value) => /^-?\d+$/.test(value))).toBe(true);
        }
        const stored = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG", month: 1 } });
        expect(Number(stored.base_forecast)).toBe(500.49);
        expect(Number(stored.final_forecast)).toBe(600.5);
    });

    test("CSV caps monthly output rather than the number of FGs", async () => {
        await createFgItems(Array.from({ length: 4167 }, (_, index) => ({ sku: `${STK_PREFIX}LIMIT-${index}`, name: "Export limit" })));
        await expect(exportCsv({ search: `${STK_PREFIX}LIMIT-`, start_month: 1, start_year: 2026, horizon: 12 }))
            .rejects.toThrow("50.000 baris bulanan");
        const countingDb = createCountingDatabase(prisma);
        await expect(getForecast(countingDb.db, { search: `${STK_PREFIX}LIMIT-`, start_month: 1, start_year: 2026, horizon: 12 }, 50_000))
            .rejects.toThrow("50.000 baris bulanan");
        // Frozen-membership read + membership-aware count, then the size guard;
        // pagination reads never run.
        expect(countingDb.callCount()).toBe(2);
    });

    test("CSV table projection follows selected columns and keeps one row per FG", async () => {
        const fg = await seedGrossSeries(300);
        const name = 'Selected, "Citrus"\r\nForecast';
        await prisma.item.update({ where: { id: fg.id }, data: { name } });
        const bytes = await exportCsv({ search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 4,
            export_columns: "need_produce,fg_name,forecast-values,fg_code" });
        const records: string[][] = parse(bytes, { bom: true });
        expect(records[0]).toEqual(["NEED PRODUCE", "NAMA", "SIZE", "TYPE", "FC Jan 2026", "FC Feb 2026", "FC Mar 2026", "FC Apr 2026", "SKU"]);
        expect(records).toHaveLength(2);
        expect(records[1]).toEqual(["200", name, "9901 ml", "FC-SVC-KATEGORI", "200", "300", "200", "500", fg.sku ?? ""]);
        expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        expect(bytes.toString("utf8")).toContain("\r\n");
    });
});

describe("forecast audit remediation boundaries", () => {
    test("rejects generated periods beyond 2100 for direct MODEL and PERCENTAGE calls", async () => {
        const previous = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        try {
            for (const forecast_method of ["MODEL", "PERCENTAGE"] as const) {
                await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, forecast_method }, update: { forecast_method } });
                await expect(run({ start_month: 12, start_year: 2100, horizon: 2 }, ACTOR)).rejects.toThrow("Periode forecast");
            }
        } finally {
            if (previous) await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: previous.forecast_method } });
            else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        }
        await expect(get({ start_month: 12, start_year: 2100, horizon: 2 })).rejects.toThrow("Periode forecast");
        await expect(detail("missing", 12, 2100, 2)).rejects.toThrow("Periode forecast");
        await expect(exportCsv({ start_month: 12, start_year: 2100, horizon: 2 })).rejects.toThrow("Periode forecast");
        expect((await get({ start_month: 12, start_year: 2100, horizon: 1 })).items).toEqual([]);
        await expect(get({ start_month: 10, start_year: 2100 })).rejects.toThrow("Periode forecast");
    });

    test("Others propagation rejects February 2100 atomically and permits January 2100", async () => {
        const fg = await createFg("BOUNDARY-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await expect(updateManual({ item_id: fg.id, month: 2, year: 2100, final_forecast: 10 }, ACTOR)).rejects.toThrow("Periode forecast");
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        await updateManual({ item_id: fg.id, month: 1, year: 2100, final_forecast: 10 }, ACTOR);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG", year: 2100 } })).toBe(12);
    });

    test.each(["=1+1", "+cmd", "-cmd", "@SUM(A1)", "\tname", "\rname", "\nname", "  =1+1", "\t @SUM(A1)"])("neutralizes CSV text %j in both projections", async (name) => {
        const fg = await createFg("CSV-FORMULA");
        await prisma.item.update({ where: { id: fg.id }, data: { name } });
        await prisma.forecast.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, base_forecast: 10, final_forecast: 10, additional_ratio: -5.25, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01") } });
        await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, mean_absolute_error: 0, safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: -5.25, need_produce: 0 } });
        for (const export_columns of [undefined, "fg_name,add_ss_ratio"] as const) {
            const csv = await exportCsv({ search: fg.sku ?? undefined, start_month: 1, start_year: 2026, horizon: 1, export_columns });
            const records: Array<Record<string, string>> = parse(csv, { bom: true, columns: true });
            expect(records[0]?.[export_columns ? "NAMA" : "NAME"]).toBe(`'${name}`);
            if (export_columns) expect(Object.values(records[0] ?? {})).toContain("-5");
        }
    });

    test("Others safety mutation uses bounded query counts for one and twelve periods", async () => {
        const counts: number[] = [];
        for (const periodCount of [1, 12]) {
            const fg = await createFg(`QUERY-OTHERS-${periodCount}`);
            await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
            await prisma.forecast.createMany({ data: Array.from({ length: periodCount }, (_, index) => ({ item_id: fg.id, item_type: "FG", year: 2026, month: index + 1, base_forecast: 10, final_forecast: 10, is_actionable: true, forecast_for: new Date(Date.UTC(2026, index, 1)), generated_in: new Date("2026-01-01") })) });
            const countingDb = createCountingDatabase(prisma);
            const { updateOthersSafetyPercentage: mutate } = await import("../../modules/application/forecast/internal/forecast.mutation.shared.js");
            await mutate(countingDb.db, { item_id: fg.id, safety_percentage: 25 }, ACTOR);
            counts.push(countingDb.callCount());
            const before = await prisma.fGSafetyStock.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
            await mutate(countingDb.db, { item_id: fg.id, safety_percentage: 25 }, ACTOR);
            const after = await prisma.fGSafetyStock.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
            expect(after.map((row) => [Number(row.safety_stock_quantity), Number(row.need_produce)])).toEqual(before.map((row) => [0, Number(row.need_produce)]));
        }
        console.info(`Others safety query counts: one=${counts[0]}, twelve=${counts[1]}`);
        expect(counts[1]).toBeLessThanOrEqual((counts[0] ?? 0) + 2);
        expect(counts[1]).toBeLessThanOrEqual(12);
    });

    test("Others safety mutation reads fresh final forecast after waiting for a row lock", async () => {
        const fg = await createFg("FRESH-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await prisma.forecast.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, base_forecast: 10, final_forecast: 10, is_actionable: true, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01") } });
        await runWhileForecastLocked({ item_id: fg.id, month: 1, year: 2026 },
            () => updateOthersSafetyPercentage({ item_id: fg.id, safety_percentage: 25 }, ACTOR),
            (holder) => holder.query('UPDATE "forecasts" SET final_forecast = 75 WHERE item_id = $1', [fg.id]).then(() => undefined));
        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        expect(Number(row.need_produce)).toBe(75);
    });
});

describe("Others batched safety integrity", () => {
    test("preserves a concurrently finalized forecast and its safety row", async () => {
        const fg = await createFg("FINALIZED-BATCH-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await prisma.forecast.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, base_forecast: 10, final_forecast: 10, need_produce: 7, is_actionable: true, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01") } });
        const safety = await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, mean_absolute_error: 1, safety_stock_quantity: 2, safety_stock_ratio: 3, z_value_used: 1.65, need_produce: 7 } });
        await runWhileForecastLocked({ item_id: fg.id, month: 1, year: 2026 },
            () => updateOthersSafetyPercentage({ item_id: fg.id, safety_percentage: 25 }, ACTOR),
            (holder) => holder.query('UPDATE "forecasts" SET status = \'FINALIZED\' WHERE item_id = $1', [fg.id]).then(() => undefined));
        const row = await prisma.forecast.findFirstOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        expect(row.status).toBe("FINALIZED");
        expect(Number(row.need_produce)).toBe(7);
        expect(await prisma.fGSafetyStock.findUniqueOrThrow({ where: { id: safety.id } })).toEqual(safety);
    });

    // L234: the old test proved one stock row per month (rm-stock BR10). S8 uses one live balance for every month (ADR 0023).
    test("uses the one live GOOD balance for every month and preserves inactive needs (BR3)", async () => {
        const fg = await createFg("STOCK-BATCH-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await setStock(fg.id, 10);
        await prisma.forecast.createMany({ data: [1, 2, 3, 4].map((month) => ({ item_id: fg.id, item_type: "FG", year: 2026, month, base_forecast: 100, final_forecast: 100, is_actionable: month !== 4, forecast_for: new Date(Date.UTC(2026, month - 1, 1)), generated_in: new Date("2026-01-01") })) });
        await updateOthersSafetyPercentage({ item_id: fg.id, safety_percentage: 25 }, ACTOR);
        const forecasts = await prisma.forecast.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
        // The live balance 10 applies to every actionable month: 90, 90, 90. Apr is not actionable.
        expect(forecasts.map((row) => Number(row.need_produce))).toEqual([90, 90, 90, 0]);
        const safety = await prisma.fGSafetyStock.findMany({ where: { item_id: fg.id, item_type: "FG" }, orderBy: { month: "asc" } });
        expect(safety.map((row) => Number(row.need_produce))).toEqual([90, 90, 90, 0]);
        expect(safety.map((row) => Number(row.safety_stock_quantity))).toEqual([0, 0, 0, 0]);
    });

    test("empty periods still save the percentage without creating forecast/safety rows", async () => {
        const fg = await createFg("EMPTY-BATCH-OTHERS");
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        await updateOthersSafetyPercentage({ item_id: fg.id, safety_percentage: 25 }, ACTOR);
        expect(await prisma.forecast.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(await prisma.fGSafetyStock.count({ where: { item_id: fg.id, item_type: "FG" } })).toBe(0);
        expect(Number((await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id, item_type: "FG" } })).safety_percentage)).toBe(25);
    });
});

describe("Others mutation lifecycle recheck", () => {
    test.each(["manual", "safety"] as const)("%s rejects deletion committed after its eligible lookup", async (mutation) => {
        const fg = await createFg(`DELETION-RACE-${mutation}`);
        await prisma.item.update({ where: { id: fg.id }, data: { is_others: true } });
        const forecast = await prisma.forecast.create({ data: { item_id: fg.id, item_type: "FG", month: 1, year: 2026, base_forecast: 10, final_forecast: 10, need_produce: 3, is_actionable: true, forecast_for: new Date("2026-01-01"), generated_in: new Date("2026-01-01") } });
        const safety = await prisma.fGSafetyStock.create({ data: { item_id: fg.id, item_type: "FG", year: 2026, month: 1, mean_absolute_error: 1, safety_stock_quantity: 2, safety_stock_ratio: 3, z_value_used: 1.65, need_produce: 3 } });
        const param = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id, item_type: "FG" } });
        const historyCount = await prisma.forecastConfigHistory.count();
        const { trashItem } = await import("../../modules/application/item/shared/item-trash.shared.js");
        let deletedAfterLookup = false;
        // The service awaits its eligible lookup before invoking $transaction.
        // This pass-through boundary commits the real lifecycle mutation just
        // before forwarding that transaction; no database result is mocked.
        const boundaryDb = new Proxy(prisma, {
            get(target, property, receiver): unknown {
                const value: unknown = Reflect.get(target, property, receiver);
                if (property !== "$transaction" || typeof value !== "function") return value;
                return async (...args: unknown[]) => {
                    await trashItem("FG", fg.id, ACTOR);
                    deletedAfterLookup = true;
                    return Reflect.apply(value, target, args);
                };
            },
        });
        const { updateManualForecast, updateOthersSafetyPercentage: updateSafety } = await import("../../modules/application/forecast/internal/forecast.mutation.shared.js");
        const operation = mutation === "manual"
            ? updateManualForecast(boundaryDb, { item_id: fg.id, month: 1, year: 2026, final_forecast: 20 }, ACTOR)
            : updateSafety(boundaryDb, { item_id: fg.id, safety_percentage: 25 }, ACTOR);
        await expect(operation).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        expect(deletedAfterLookup).toBe(true);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).not.toBeNull();
        expect(await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { item_id: fg.id, item_type: "FG" } })).toEqual(param);
        expect(await prisma.forecast.findMany({ where: { item_id: fg.id, item_type: "FG" } })).toEqual([forecast]);
        expect(await prisma.fGSafetyStock.findMany({ where: { item_id: fg.id, item_type: "FG" } })).toEqual([safety]);
        expect(await prisma.forecastConfigHistory.count()).toBe(historyCount);
    });
});

describe("forecast.service.get transaction budget", () => {
    // S22: connection wait plus execution must end before the 60 s request timeout of app.ts.
    const HTTP_BUDGET_MS = 55_000;

    test("keeps maxWait plus timeout within the HTTP budget and bounds the SQL with SET LOCAL statement_timeout first", async () => {
        let options: { maxWait?: number; timeout?: number } | undefined;
        const statements: string[] = [];
        let statementTimeout: unknown;
        const record = <T extends object>(target: T): T => new Proxy(target, {
            get(source, key, receiver): unknown {
                const value: unknown = Reflect.get(source, key, receiver);
                if ((key !== "$executeRaw" && key !== "$queryRaw") || typeof value !== "function") return value;
                return (...args: unknown[]) => {
                    statements.push(Array.isArray(args[0]) ? args[0].join("") : String(args[0]));
                    return Reflect.apply(value, source, args);
                };
            },
        });
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy, so the property is replaced and restored.
        const originalTransaction = prisma.$transaction;
        const boundTransaction = prisma.$transaction.bind(prisma);
        Reflect.set(prisma, "$transaction", (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, txOptions?: { maxWait?: number; timeout?: number }) => {
            options = txOptions;
            return boundTransaction(async (tx) => {
                const result = await fn(record(tx));
                statementTimeout = (await tx.$queryRaw<{ statement_timeout: string }[]>`SHOW statement_timeout`)[0]?.statement_timeout;
                return result;
            }, txOptions as Parameters<typeof boundTransaction>[1]);
        });
        try {
            await get({ search: "FC-SVC-NO-MATCH", start_month: 1, start_year: 2026, horizon: 2 });
        } finally {
            prisma.$transaction = originalTransaction;
        }

        expect(options?.maxWait).toBeDefined();
        expect(options?.timeout).toBeDefined();
        expect((options?.maxWait ?? Infinity) + (options?.timeout ?? Infinity)).toBeLessThanOrEqual(HTTP_BUDGET_MS);
        expect(statements[0]).toMatch(/^\s*SET LOCAL statement_timeout = '50s'\s*$/);
        expect(statementTimeout).toBe("50s");
        expect(50_000).toBeLessThanOrEqual(options?.timeout ?? 0);
    });
});
