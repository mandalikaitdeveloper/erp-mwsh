import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as toleranceService from "../../../modules/application/warehouse/stock-opname/tolerance/tolerance.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { lockWaiters, waitUntil } from "./fixtures.js";

const WH = "sotl-wh-";
const all: WarehouseScope = { all: true };
const ACTOR = "sotl-actor@test.local";
let qcSlug = ""; // the slug ensureQcWarehouse returned in beforeAll

async function clean() {
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
}

beforeAll(async () => {
    await clean();
    await prisma.warehouse.create({ data: { slug: `${WH}std`, name: "SOTL STD", type: ["FINISH_GOODS"] } });
    qcSlug = (await ensureQcWarehouse()).slug;
    await prisma.warehouse.create({ data: { slug: `${WH}gone`, name: "SOTL GONE", type: ["FINISH_GOODS"], deleted_at: new Date() } });
});

afterAll(clean);

describe("opname tolerance (BR24)", () => {
    test("changes the tolerance of a STANDARD Warehouse and answers the Warehouse detail", async () => {
        const result = await toleranceService.update(`${WH}std`, { opname_tolerance_pct: 2.5 }, ACTOR, all);

        expect(ResponseWarehouseSchema.safeParse(result).success).toBe(true);
        expect(result.opname_tolerance_pct).toBe(2.5);
        expect(result.main_kind).toBeNull();
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${WH}std` } });
        expect(row.opname_tolerance_pct.toString()).toBe("2.5");
        expect(row.updated_by).toBe(ACTOR);
    });

    test("answers 404 for a Warehouse outside the scope or a missing one", async () => {
        await expect(toleranceService.update(`${WH}std`, { opname_tolerance_pct: 1 }, ACTOR, { all: false, slugs: [`${WH}other`] })).rejects.toMatchObject({ statusCode: 404 });
        await expect(toleranceService.update(`${WH}missing`, { opname_tolerance_pct: 1 }, ACTOR, all)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("answers 400 for a QC_INCOMING or a deleted Warehouse", async () => {
        for (const slug of [qcSlug,`${WH}gone`]) {
            await expect(toleranceService.update(slug, { opname_tolerance_pct: 1 }, ACTOR, all)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
        }
    });

    test("answers 400 when the Warehouse stops being STANDARD while the update waits for its row (D14)", async () => {
        await prisma.warehouse.create({ data: { slug: `${WH}race`, name: "SOTL RACE", type: ["RAW_MATERIAL"] } });
        const baseline = await lockWaiters();
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const ready = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE slug = ${`${WH}race`} FOR UPDATE`;
            locked();
            await held;
            // Only one QC_INCOMING row can exist (BR35): the one QC Warehouse gives up the role, the race row takes it.
            await tx.warehouse.update({ where: { slug: qcSlug }, data: { stock_role: "STANDARD" } });
            await tx.warehouse.update({ where: { slug: `${WH}race` }, data: { stock_role: "QC_INCOMING" } });
        });
        await ready;

        const update = toleranceService.update(`${WH}race`, { opname_tolerance_pct: 3 }, ACTOR, all).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitUntil(async () => (await lockWaiters()) > baseline);
        release();
        await holder;
        const outcome = await update;

        expect(outcome).toMatchObject({ error: { statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" } });
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${WH}race` } });
        expect(row.opname_tolerance_pct.toString()).toBe("0");
        // Give the role back to the one QC Warehouse for the other tests of this file.
        await prisma.warehouse.update({ where: { slug: `${WH}race` }, data: { stock_role: "STANDARD" } });
        await prisma.warehouse.update({ where: { slug: qcSlug }, data: { stock_role: "QC_INCOMING" } });
    });
});
