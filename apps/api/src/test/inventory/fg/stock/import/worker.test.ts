import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as warehouseService from "../../../../../modules/application/warehouse/warehouse.service.js";
import * as importService from "../../../../../modules/application/inventory/fg/stock/import/import.service.js";
import { processFGStockImportJob } from "../../../../../modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.js";

// S05 Langkah 2b: CONDITION flows from the preview cache through the worker to the bulk writer.
const ACTOR = "fg-stock-worker.test@test.local";
const now = new Date();
const periodMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const period = `${periodMonth.getUTCFullYear()}-${String(periodMonth.getUTCMonth() + 1).padStart(2, "0")}`;
const ids = { fg: "", wh: "", outlet: "" };

async function cleanup() {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "FG-WRK-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "FG-WRK-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: "fg-wrk-wh" } });
    await prisma.outlet.deleteMany({ where: { code: "FG-WRK-OUT" } });
}

beforeEach(async () => {
    await cleanup();
    ids.fg = (await prisma.finishGood.create({ data: { code: "FG-WRK-1", slug: "fg-wrk-1", name: "FG Worker" } })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "fg-wrk-wh", name: "FG Worker WH", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    ids.outlet = (await prisma.outlet.create({ data: { code: "FG-WRK-OUT", slug: "fg-wrk-out", name: "FG Worker Outlet" } })).id;
});
afterEach(cleanup);

const balance = async (locationId: string, condition: "GOOD" | "REJECT") =>
    (await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: ids.fg, location_id: locationId, stock_condition: condition, period_month: periodMonth } } }))?.qty ?? null;

const runJob = (importId: string) => processFGStockImportJob({
    data: { import_id: importId, actorEmail: ACTOR, period_month: period },
    updateProgress: async () => undefined,
});

describe("processFGStockImportJob — preview to worker to balance", () => {
    test("GOOD, REJECT, and QTY 0 rows set only their own condition at a warehouse and an outlet", async () => {
        await prisma.fGStock.createMany({ data: [
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
            { fg_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: periodMonth, qty: 4 },
        ] });
        const preview = await importService.preview(Buffer.from(
            "CODE,LOCATION,CONDITION,QTY\nFG-WRK-1,fg-wrk-wh,GOOD,100\nFG-WRK-1,FG-WRK-OUT,REJECT,6\nFG-WRK-1,fg-wrk-wh,REJECT,0\n",
        ), ACTOR);
        expect(preview.valid).toBe(3);

        const result = await runJob(preview.import_id);
        expect(result).toMatchObject({ total: 3, applied: 3, skipped: 0 });
        expect(await balance(ids.wh, "GOOD")).toBe(100);
        expect(await balance(ids.wh, "REJECT")).toBe(0);
        expect(await balance(ids.outlet, "REJECT")).toBe(6);
        expect(await balance(ids.outlet, "GOOD")).toBe(4);
    });
});

describe("processFGStockImportJob — cached rows are parsed again (SEC-BE-07)", () => {
    test("a tampered cache row with a negative QTY is skipped with a warning; valid rows still apply", async () => {
        const importId = crypto.randomUUID();
        await ImportCacheService.save("fg:stock:import", importId, {
            import_id: importId, total: 2, valid: 2, invalid: 0, createdAt: Date.now(),
            rows: [
                { code: "FG-WRK-1", location: "fg-wrk-wh", condition: "GOOD", qty: 7, errors: [] },
                { code: "FG-WRK-1", location: "fg-wrk-wh", condition: "REJECT", qty: -5, errors: [] },
            ],
        }, ACTOR);
        const result = await runJob(importId);
        expect(result).toMatchObject({ applied: 1, skipped: 1 });
        expect(result.warnings.join(" ")).toContain("tidak valid");
        expect(await (async () => (await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth } } }))?.qty ?? null)()).toBe(7);
        expect(await prisma.fGStock.count({ where: { fg_id: ids.fg, stock_condition: "REJECT" } })).toBe(0);
    });
});

describe("processFGStockImportJob — stock_role race (review r1 F2)", () => {
    async function lockWaiters(): Promise<number> {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
        `;
        return row?.waiting ?? 0;
    }
    async function waitUntil(done: () => Promise<boolean>): Promise<void> {
        for (let attempt = 0; attempt < 250; attempt += 1) {
            if (await done()) return;
            await Bun.sleep(20);
        }
        throw new Error("race setup timed out");
    }

    test("a stock_role change and a concurrent import row never both commit", async () => {
        const importId = crypto.randomUUID();
        await ImportCacheService.save("fg:stock:import", importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, createdAt: Date.now(),
            rows: [{ code: "FG-WRK-1", location: "fg-wrk-wh", condition: "GOOD", qty: 7, errors: [] }],
        }, ACTOR);
        // A test transaction holds the item row lock, so the bulk row transaction waits after its early reads.
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${ids.fg} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const job = runJob(importId);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        let roleSettled = false;
        const roleChange = warehouseService.update("fg-wrk-wh", { stock_role: "QC_INCOMING" }, ACTOR).finally(() => { roleSettled = true; });
        await waitUntil(async () => roleSettled || (await lockWaiters()) >= 2);
        release();
        await holder;
        const [imported, changed] = await Promise.allSettled([job, roleChange]);

        expect(imported.status === "fulfilled" && imported.value.applied).toBe(1);
        expect(changed.status === "rejected" && changed.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: ids.wh } })).stock_role).toBe("STANDARD");
        expect(await prisma.fGStock.count({ where: { fg_id: ids.fg } })).toBe(1);
    });
});
