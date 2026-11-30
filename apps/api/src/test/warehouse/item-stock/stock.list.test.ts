import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { QueryItemStockSchema, ResponseItemStockSchema, type ResponseItemStockDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import {
    NOV, OCT, cleanupItemStock, findRow, get, newItem, newWarehouse, postStock, query,
    restoreItem, tokenWith, trashItem, type StockLine,
} from "./stock.fixture.js";

// GET /api/app/warehouse/item-stock/{fg,rm} (Daftar). Covers BR1, BR7, BR20, BR35, BR40, AC1, AC8, AC27,
// AC59, AC60, AC63, the ADR 0013 window, and the query count of D09. Each describe owns its prefix and its
// Warehouses, so one search or filter sees only the rows of its own describe.

const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const PATH = "/api/app/warehouse/item-stock/fg";

describe("GET /api/app/warehouse/item-stock/fg (Daftar, base data)", () => {
    const P = "isl-";
    const SBY = `${P}gfg-sby`;
    const CBB = `${P}gfg-cbb`;
    const SKU = { gor: `${P}GOR-30`, abc: `${P}ABC-10`, oct: `${P}OCT-6`, neu: `${P}NEW-01`, del: `${P}DEL-01` };
    let token = "";
    let sbyId = "";
    let delId = "";

    beforeAll(async () => {
        await cleanupItemStock(P);
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
        sbyId = await newWarehouse({ slug: SBY, name: "ISL Sidoarjo", types: ["FINISH_GOODS"] });
        const cbbId = await newWarehouse({ slug: CBB, name: "ISL Cibubur", types: ["FINISH_GOODS"] });
        const gor = await newItem("FG", SKU.gor, `${P}Gor 30`);
        const abc = await newItem("FG", SKU.abc, `${P}Abc 10`);
        const oct = await newItem("FG", SKU.oct, `${P}Oct 6`);
        await newItem("FG", SKU.neu, `${P}New 01`);
        delId = await newItem("FG", SKU.del, `${P}Del 01`);
        await postStock(sbyId, [{ itemId: gor, itemType: "FG", period: NOV, delta: 10 }]);
        await postStock(cbbId, [
            { itemId: gor, itemType: "FG", period: NOV, delta: 4 },
            { itemId: abc, itemType: "FG", condition: "REJECT", period: NOV, delta: 2 },
        ]);
        await postStock(sbyId, [{ itemId: oct, itemType: "FG", period: OCT, delta: 6 }]);
        await postStock(sbyId, [{ itemId: delId, itemType: "FG", period: NOV, delta: 3 }]);
        await trashItem(delId);
        token = await tokenWith([FG_READ]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    });

    const list = async (params: Record<string, string>): Promise<ResponseItemStockDTO> => {
        const res = await get(`${PATH}?${query({ search: P, period_month: "2026-11", ...params })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSchema.parse((await res.json()).data);
    };

    test("AC1: shows one row per Warehouse with its balance and a total of 14", async () => {
        const body = await list({});
        const gor = findRow(body.items, SKU.gor);

        expect(gor.balances).toHaveLength(2);
        expect(gor.balances).toEqual(expect.arrayContaining([
            expect.objectContaining({ location_slug: SBY, good_qty: 10, total_qty: 10 }),
            expect.objectContaining({ location_slug: CBB, good_qty: 4, total_qty: 4 }),
        ]));
        expect(gor.total_qty).toBe(14);
        expect(body.locations.map((location) => location.slug)).toEqual(expect.arrayContaining([SBY, CBB]));
    });

    test("AC8 and BR7: a month without a row reads 0 and shows the last balance of the earlier month", async () => {
        const november = findRow((await list({})).items, SKU.oct);
        const october = findRow((await list({ period_month: "2026-10" })).items, SKU.oct);

        expect(november.total_qty).toBe(0);
        expect(november.balances).toEqual([]);
        expect(november.last_balance).toEqual({ period_month: "2026-10", total_qty: 6 });
        expect(october.total_qty).toBe(6);
        expect(october.last_balance).toBeNull();
    });

    test("BR20: reads only the requested month and never adds another month", async () => {
        const december = findRow((await list({ period_month: "2026-12" })).items, SKU.gor);

        expect(december.total_qty).toBe(0);
        expect(december.last_balance).toEqual({ period_month: "2026-11", total_qty: 14 });
    });

    test("AC60 and BR35: a live item with no stock shows 0, and a trashed item is in no row", async () => {
        const body = await list({});
        const neu = findRow(body.items, SKU.neu);

        expect(neu.total_qty).toBe(0);
        expect(neu.balances).toEqual([]);
        expect(body.items.map((item) => item.sku)).not.toContain(SKU.del);
    });

    test("BR40: a restored item shows again with its stock, because its rows stayed", async () => {
        await restoreItem(delId);
        try {
            const del = findRow((await list({})).items, SKU.del);
            expect(del.total_qty).toBe(3);
        } finally {
            await trashItem(delId);
        }
    });

    test("AC63: the Lokasi filter keeps only GOR-30 with 10", async () => {
        const body = await list({ location_slug: SBY });

        expect(body.items.map((item) => item.sku)).toEqual([SKU.gor]);
        expect(findRow(body.items, SKU.gor).total_qty).toBe(10);
        expect(findRow(body.items, SKU.gor).balances).toEqual([expect.objectContaining({ location_slug: SBY, total_qty: 10 })]);
    });

    test("AC63: the Kondisi filter REJECT alone keeps only ABC-10", async () => {
        const body = await list({ stock_condition: "REJECT" });

        expect(body.items.map((item) => item.sku)).toEqual([SKU.abc]);
        expect(findRow(body.items, SKU.abc).total_qty).toBe(2);
    });

    test("AC63: with both filters removed every live item shows again", async () => {
        const body = await list({});

        expect(body.items.map((item) => item.sku)).toEqual([SKU.abc, SKU.gor, SKU.neu, SKU.oct]);
        expect(body.total).toBe(4);
    });

    test("ADR 0013: a window of page times take above 10,000 answers 422, and exactly 10,000 answers 200", async () => {
        const over = await get(`${PATH}?${query({ search: P, page: "101", take: "100" })}`, token);
        const exact = await get(`${PATH}?${query({ search: P, page: "100", take: "100" })}`, token);

        expect(over.status).toBe(422);
        expect(exact.status).toBe(200);
    });
});

describe("GET /api/app/warehouse/item-stock/fg (Daftar, any item in any Warehouse)", () => {
    const A = "isa-";
    const SKU_KTB = `${A}KTB-OTB`;
    const SKU_FO = `${A}FO-AAA`;
    let fg = "";
    let rm = "";

    beforeAll(async () => {
        await cleanupItemStock(A);
        const sby = await newWarehouse({ slug: `${A}gfg-sby`, name: "ISA Sidoarjo", types: ["FINISH_GOODS"] });
        const prd = await newWarehouse({ slug: `${A}grm-prd`, name: "ISA Produksi", types: ["RAW_MATERIAL"] });
        const ktb = await newItem("FG", SKU_KTB, `${A}Ktb Otb`);
        const fo = await newItem("RM", SKU_FO, `${A}Fo AAA`);
        await postStock(sby, [{ itemId: ktb, itemType: "FG", period: NOV, delta: 12 }]);
        await postStock(prd, [{ itemId: ktb, itemType: "FG", period: NOV, delta: 12 }]);
        await postStock(sby, [{ itemId: fo, itemType: "RM", period: NOV, delta: 5 }]);
        fg = await tokenWith([FG_READ]);
        rm = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(A));

    test("AC27: an FG item shows in FG Warehouses and in a RAW_MATERIAL Warehouse, and an RM item shows at an FG Warehouse", async () => {
        const fgBody = ResponseItemStockSchema.parse((await (await get(`${PATH}?${query({ search: A, period_month: "2026-11" })}`, fg)).json()).data);
        const rmBody = ResponseItemStockSchema.parse((await (await get(`/api/app/warehouse/item-stock/rm?${query({ search: A, period_month: "2026-11" })}`, rm)).json()).data);

        const ktb = findRow(fgBody.items, SKU_KTB);
        expect(ktb.total_qty).toBe(24);
        expect(ktb.balances).toEqual(expect.arrayContaining([
            expect.objectContaining({ location_slug: `${A}gfg-sby`, total_qty: 12 }),
            expect.objectContaining({ location_slug: `${A}grm-prd`, total_qty: 12 }),
        ]));
        expect(findRow(rmBody.items, SKU_FO).balances).toEqual([expect.objectContaining({ location_slug: `${A}gfg-sby`, total_qty: 5 })]);
    });

    test("the FG route lists no RM item and the RM route lists no FG item", async () => {
        const fgBody = ResponseItemStockSchema.parse((await (await get(`${PATH}?${query({ search: A, period_month: "2026-11" })}`, fg)).json()).data);
        const rmBody = ResponseItemStockSchema.parse((await (await get(`/api/app/warehouse/item-stock/rm?${query({ search: A, period_month: "2026-11" })}`, rm)).json()).data);

        expect(fgBody.items.map((item) => item.sku)).not.toContain(SKU_FO);
        expect(rmBody.items.map((item) => item.sku)).not.toContain(SKU_KTB);
    });
});

describe("GET /api/app/warehouse/item-stock/fg (Daftar, query count D09)", () => {
    const Q = "isq-";

    beforeAll(async () => {
        await cleanupItemStock(Q);
        const sby = await newWarehouse({ slug: `${Q}gfg-sby`, name: "ISQ Sidoarjo", types: ["FINISH_GOODS"] });
        const solo = await newItem("FG", `${Q}SOLO-01`, `${Q}Solo 01`);
        await postStock(sby, [{ itemId: solo, itemType: "FG", period: NOV, delta: 1 }]);
        const lines: StockLine[] = [];
        for (let index = 1; index <= 100; index++) {
            const id = await newItem("FG", `${Q}B-${String(index).padStart(3, "0")}`, `${Q}Bulk ${index}`);
            lines.push({ itemId: id, itemType: "FG", period: NOV, delta: 1 });
        }
        await postStock(sby, lines);
    });

    afterAll(() => cleanupItemStock(Q));

    // Counts the statements of one list read. The service takes a counting client (countingTx, D09), so the count
    // covers every call the service makes. The statement count must not depend on the number of rows.
    const statementsOf = async (search: string, take: number): Promise<{ statements: number; rows: number }> => {
        let statements = 0;
        const counted = countingTx(prisma, () => { statements += 1; });
        const body = await stockService.list("FG", QueryItemStockSchema.parse({ search, period_month: "2026-11", take }), counted);
        return { statements, rows: body.items.length };
    };

    test("D09: the same number of statements answers 1 row and 100 rows", async () => {
        const one = await statementsOf(`${Q}SOLO`, 25);
        const many = await statementsOf(`${Q}B-`, 100);

        expect(one.rows).toBe(1);
        expect(many.rows).toBe(100);
        expect(one.statements).toBeGreaterThan(0);
        expect(many.statements).toBe(one.statements);
    });
});

