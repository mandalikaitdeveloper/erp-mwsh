import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { QueryItemStockSummarySchema, ResponseItemStockSummarySchema, type ResponseItemStockSummaryDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import {
    NOV, OCT, cleanupItemStock, findRow, get, newItem, newWarehouse, postStock, query, tokenWith, trashItem,
    type StockLine,
} from "./stock.fixture.js";

// GET /api/app/warehouse/item-stock/{fg,rm}/summary (Ringkasan). Covers BR10, BR7, AC60 (summary part), AC62,
// and the range rule of api.md (at most 12 months). Fisik is GOOD + HOLD + REJECT of every live Warehouse.
// Tersedia is GOOD outside the QC Warehouse (BR10).

const P = "iss-";
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const SKU = { fo: `${P}FO-AAA`, foQc: `${P}FO-QC`, neu: `${P}NEW-01`, del: `${P}DEL-01`, oct: `${P}OCT-6` };

describe("GET /api/app/warehouse/item-stock/summary (Ringkasan)", () => {
    let fgToken = "";
    let rmToken = "";

    beforeAll(async () => {
        await cleanupItemStock(P);
        const sby = await newWarehouse({ slug: `${P}gfg-sby`, name: "ISS Sidoarjo", types: ["FINISH_GOODS"] });
        const prd = await newWarehouse({ slug: `${P}grm-prd`, name: "ISS Produksi", types: ["RAW_MATERIAL"] });
        const qc = await newWarehouse({ slug: `${P}grm-qc`, name: "ISS QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
        const fo = await newItem("RM", SKU.fo, `${P}Fo AAA`);
        const foQc = await newItem("RM", SKU.foQc, `${P}Fo QC`);
        const oct = await newItem("FG", SKU.oct, `${P}Oct 6`);
        await newItem("FG", SKU.neu, `${P}New 01`);
        const del = await newItem("FG", SKU.del, `${P}Del 01`);
        await postStock(prd, [
            { itemId: fo, itemType: "RM", period: NOV, delta: 8 },
            { itemId: fo, itemType: "RM", condition: "REJECT", period: NOV, delta: 3 },
        ]);
        await postStock(qc, [{ itemId: foQc, itemType: "RM", period: NOV, delta: 5 }]);
        await postStock(sby, [{ itemId: oct, itemType: "FG", period: OCT, delta: 6 }]);
        await postStock(sby, [{ itemId: del, itemType: "FG", period: NOV, delta: 3 }]);
        await trashItem(del);
        fgToken = await tokenWith([FG_READ]);
        rmToken = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(P));

    const summary = async (type: "fg" | "rm", params: Record<string, string>): Promise<ResponseItemStockSummaryDTO> => {
        const token = type === "fg" ? fgToken : rmToken;
        const res = await get(`/api/app/warehouse/item-stock/${type}/summary?${query({ search: P, ...params })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSummarySchema.parse((await res.json()).data);
    };

    test("AC62: the month cell shows Fisik 11, Tersedia 8, Good 8, and Reject 3", async () => {
        const body = await summary("rm", { period_month: "2026-11", period_month_to: "2026-11" });
        const fo = findRow(body.items, SKU.fo);

        expect(fo.months).toEqual([{
            period_month: "2026-11",
            total_qty: 11,
            available_qty: 8,
            good_qty: 8,
            hold_qty: 0,
            reject_qty: 3,
        }]);
    });

    test("BR10: a GOOD balance at the QC Warehouse is not in Tersedia", async () => {
        const body = await summary("rm", { period_month: "2026-11", period_month_to: "2026-11" });

        expect(findRow(body.items, SKU.foQc).months).toEqual([
            { period_month: "2026-11", total_qty: 5, available_qty: 0, good_qty: 5, hold_qty: 0, reject_qty: 0 },
        ]);
    });

    test("BR7 and BR20: a month without a row reads 0 in that month only", async () => {
        const body = await summary("fg", { period_month: "2026-10", period_month_to: "2026-11" });
        const oct = findRow(body.items, SKU.oct);

        expect(oct.months).toEqual([
            { period_month: "2026-10", total_qty: 6, available_qty: 6, good_qty: 6, hold_qty: 0, reject_qty: 0 },
            { period_month: "2026-11", total_qty: 0, available_qty: 0, good_qty: 0, hold_qty: 0, reject_qty: 0 },
        ]);
    });

    test("AC60: a live item with no stock shows zeros, and a trashed item is in no row", async () => {
        const body = await summary("fg", { period_month: "2026-11", period_month_to: "2026-11" });
        const neu = findRow(body.items, SKU.neu);

        expect(neu.months[0]).toMatchObject({ total_qty: 0, available_qty: 0 });
        expect(body.items.map((item) => item.sku)).not.toContain(SKU.del);
    });

    test("api.md: a range of exactly 12 months answers 200 with 12 month cells", async () => {
        const body = await summary("fg", { period_month: "2026-01", period_month_to: "2026-12" });

        expect(findRow(body.items, SKU.oct).months).toHaveLength(12);
    });

    test("api.md: a range of 13 months answers 422", async () => {
        const res = await get(`/api/app/warehouse/item-stock/fg/summary?${query({ period_month: "2026-01", period_month_to: "2027-01" })}`, fgToken);

        expect(res.status).toBe(422);
    });

    test("api.md: a range above 12 months answers 422", async () => {
        const res = await get(`/api/app/warehouse/item-stock/fg/summary?${query({ period_month: "2026-01", period_month_to: "2027-02" })}`, fgToken);

        expect(res.status).toBe(422);
    });

    test("api.md: a range that ends before it starts answers 422", async () => {
        const res = await get(`/api/app/warehouse/item-stock/fg/summary?${query({ period_month: "2026-11", period_month_to: "2026-10" })}`, fgToken);

        expect(res.status).toBe(422);
    });
});

describe("GET /api/app/warehouse/item-stock/fg/summary (Ringkasan, query count D09)", () => {
    const Q = "isx-";

    beforeAll(async () => {
        await cleanupItemStock(Q);
        const sby = await newWarehouse({ slug: `${Q}gfg-sby`, name: "ISX Sidoarjo", types: ["FINISH_GOODS"] });
        const solo = await newItem("FG", `${Q}SOLO-01`, `${Q}Solo 01`);
        const bulk: string[] = [];
        for (let index = 1; index <= 100; index++) {
            bulk.push(await newItem("FG", `${Q}B-${String(index).padStart(3, "0")}`, `${Q}Bulk ${index}`));
        }
        // Stock in two of the three months, so the range reads rows and empty months.
        const octLines: StockLine[] = [{ itemId: solo, itemType: "FG", period: OCT, delta: 1 }];
        const novLines: StockLine[] = [{ itemId: solo, itemType: "FG", period: NOV, delta: 1 }];
        for (const id of bulk) {
            octLines.push({ itemId: id, itemType: "FG", period: OCT, delta: 1 });
            novLines.push({ itemId: id, itemType: "FG", period: NOV, delta: 1 });
        }
        await postStock(sby, octLines);
        await postStock(sby, novLines);
    });

    afterAll(() => cleanupItemStock(Q));

    // Counts the statements of one summary read over Oct to Dec 2026. The count must not depend on the row count.
    const statementsOf = async (search: string, take: number): Promise<{ statements: number; rows: number; months: number }> => {
        let statements = 0;
        const counted = countingTx(prisma, () => { statements += 1; });
        const params = QueryItemStockSummarySchema.parse({ search, period_month: "2026-10", period_month_to: "2026-12", take });
        const body = await stockService.summary("FG", params, counted);
        return { statements, rows: body.items.length, months: body.items[0]?.months.length ?? 0 };
    };

    test("D09: the same number of statements answers 1 row and 100 rows over a 3-month range", async () => {
        const one = await statementsOf(`${Q}SOLO`, 25);
        const many = await statementsOf(`${Q}B-`, 100);

        expect(one.rows).toBe(1);
        expect(many.rows).toBe(100);
        expect(one.months).toBe(3);
        expect(many.months).toBe(3);
        expect(one.statements).toBeGreaterThan(0);
        expect(many.statements).toBe(one.statements);
    });

    test("D09: the route answers the 100-row range with the shared schema", async () => {
        const token = await tokenWith(["warehouse:item-stock:fg:read"]);
        const res = await get(`/api/app/warehouse/item-stock/fg/summary?${query({ search: `${Q}B-`, period_month: "2026-10", period_month_to: "2026-12", take: "100" })}`, token);

        expect(res.status).toBe(200);
        expect(ResponseItemStockSummarySchema.parse((await res.json()).data).items).toHaveLength(100);
    });
});
