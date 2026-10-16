import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as warehouseService from "../../../../../modules/application/warehouse/warehouse.service.js";
import * as importService from "../../../../../modules/application/inventory/rm/stock/import/import.service.js";
import { processRMStockImportJob } from "../../../../../modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.js";

// S05 Langkah 2b: CONDITION flows from the preview cache through the worker to the bulk writer.
const ACTOR = "rm-stock-worker.test@test.local";
const now = new Date();
const periodMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const period = `${periodMonth.getUTCFullYear()}-${String(periodMonth.getUTCMonth() + 1).padStart(2, "0")}`;
const ids = { rm: "", wh: "" };

async function cleanup() {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "RM-WRK-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "RM-WRK-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: "rm-wrk-wh" } });
}

beforeEach(async () => {
    await cleanup();
    ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "RM-WRK-1", slug: "rm-wrk-1", name: "RM Worker" } })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "rm-wrk-wh", name: "RM Worker WH", type: ["RAW_MATERIAL"] } })).id;
});
afterEach(cleanup);

const balance = async (condition: "GOOD" | "HOLD" | "REJECT") =>
    Number((await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: ids.rm, location_id: ids.wh, stock_condition: condition, period_month: periodMonth } } }))?.qty ?? NaN);

const runJob = (importId: string) => processRMStockImportJob({
    data: { import_id: importId, actorEmail: ACTOR, period_month: period },
    updateProgress: async () => undefined,
});

describe("processRMStockImportJob — preview to worker to balance", () => {
    test("GOOD, REJECT, and QTY 0 rows set only their own condition", async () => {
        await prisma.rMStock.createMany({ data: [
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "HOLD", period_month: periodMonth, qty: 3 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
        ] });
        const preview = await importService.preview(Buffer.from(
            "BARCODE,LOCATION,CONDITION,QTY\nRM-WRK-1,rm-wrk-wh,GOOD,100\nRM-WRK-1,rm-wrk-wh,REJECT,7\nRM-WRK-1,rm-wrk-wh,HOLD,0\n",
        ), ACTOR);
        expect(preview.valid).toBe(3);

        const result = await runJob(preview.import_id);
        expect(result).toMatchObject({ total: 3, applied: 3, unchanged: 0, skipped: 0 });
        expect(await balance("GOOD")).toBe(100);
        expect(await balance("REJECT")).toBe(7);
        expect(await balance("HOLD")).toBe(0);
        const movements = await prisma.stockMovement.findMany({ where: { entity_id: ids.rm }, orderBy: { stock_condition: "asc" } });
        expect(movements.map((m) => [m.stock_condition, m.type, Number(m.qty)])).toEqual([
            ["GOOD", "IN", 10],
            ["HOLD", "OUT", 3],
            ["REJECT", "OUT", 3],
        ]);
    });

    test("a REJECT row never adds to GOOD", async () => {
        const preview = await importService.preview(Buffer.from("BARCODE,LOCATION,CONDITION,QTY\nRM-WRK-1,rm-wrk-wh,REJECT,4.5\n"), ACTOR);
        await runJob(preview.import_id);
        expect(await balance("REJECT")).toBe(4.5);
        expect(await prisma.rMStock.count({ where: { rm_id: ids.rm, stock_condition: "GOOD" } })).toBe(0);
    });
});

describe("processRMStockImportJob — cached rows are parsed again (SEC-BE-07)", () => {
    test("a tampered cache row with a negative QTY is skipped with a warning; valid rows still apply", async () => {
        const importId = crypto.randomUUID();
        await ImportCacheService.save("rm:stock:import", importId, {
            import_id: importId, total: 2, valid: 2, invalid: 0, createdAt: Date.now(),
            rows: [
                { barcode: "RM-WRK-1", location: "rm-wrk-wh", condition: "GOOD", qty: 7, errors: [] },
                { barcode: "RM-WRK-1", location: "rm-wrk-wh", condition: "REJECT", qty: -5, errors: [] },
            ],
        }, ACTOR);
        const result = await runJob(importId);
        expect(result).toMatchObject({ applied: 1, skipped: 1 });
        expect(result.warnings.join(" ")).toContain("tidak valid");
        expect(await (async () => Number((await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth } } }))?.qty ?? NaN))()).toBe(7);
        expect(await prisma.rMStock.count({ where: { rm_id: ids.rm, stock_condition: "REJECT" } })).toBe(0);
    });
});

describe("processRMStockImportJob — stock_role race (review r1 F2)", () => {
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
        await ImportCacheService.save("rm:stock:import", importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, createdAt: Date.now(),
            rows: [{ barcode: "RM-WRK-1", location: "rm-wrk-wh", condition: "GOOD", qty: 7, errors: [] }],
        }, ACTOR);
        // A test transaction holds the item row lock, so the bulk row transaction waits after its early reads.
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${ids.rm} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const job = runJob(importId);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        let roleSettled = false;
        const roleChange = warehouseService.update("rm-wrk-wh", { stock_role: "QC_INCOMING" }, ACTOR).finally(() => { roleSettled = true; });
        await waitUntil(async () => roleSettled || (await lockWaiters()) >= 2);
        release();
        await holder;
        const [imported, changed] = await Promise.allSettled([job, roleChange]);

        expect(imported.status === "fulfilled" && imported.value.applied).toBe(1);
        expect(changed.status === "rejected" && changed.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: ids.wh } })).stock_role).toBe("STANDARD");
        expect(await prisma.rMStock.count({ where: { rm_id: ids.rm } })).toBe(1);
    });
});
