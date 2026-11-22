import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as toleranceService from "../../../modules/application/warehouse/stock-opname/tolerance/tolerance.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";

const WH = "sotl-wh-";
const all: WarehouseScope = { all: true };
const ACTOR = "sotl-actor@test.local";

async function clean() {
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
}

beforeAll(async () => {
    await clean();
    await prisma.warehouse.create({ data: { slug: `${WH}std`, name: "SOTL STD", type: ["FINISH_GOODS"] } });
    await prisma.warehouse.create({ data: { slug: `${WH}qc`, name: "SOTL QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
    await prisma.warehouse.create({ data: { slug: `${WH}gone`, name: "SOTL GONE", type: ["FINISH_GOODS"], deleted_at: new Date() } });
});

afterAll(clean);

describe("opname tolerance (BR24)", () => {
    test("changes the tolerance of a STANDARD Warehouse and answers the Warehouse detail", async () => {
        const result = await toleranceService.update(`${WH}std`, { opname_tolerance_pct: 2.5 }, ACTOR, all);

        expect(ResponseWarehouseSchema.safeParse(result).success).toBe(true);
        expect(result.opname_tolerance_pct).toBe(2.5);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${WH}std` } });
        expect(row.opname_tolerance_pct.toString()).toBe("2.5");
        expect(row.updated_by).toBe(ACTOR);
    });

    test("answers 404 for a Warehouse outside the scope or a missing one", async () => {
        await expect(toleranceService.update(`${WH}std`, { opname_tolerance_pct: 1 }, ACTOR, { all: false, slugs: [`${WH}other`] })).rejects.toMatchObject({ statusCode: 404 });
        await expect(toleranceService.update(`${WH}missing`, { opname_tolerance_pct: 1 }, ACTOR, all)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("answers 400 for a QC_INCOMING or a deleted Warehouse", async () => {
        for (const slug of [`${WH}qc`, `${WH}gone`]) {
            await expect(toleranceService.update(slug, { opname_tolerance_pct: 1 }, ACTOR, all)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
        }
    });
});
