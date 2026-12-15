import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import { QueryItemStockSchema, ResponseItemStockSchema, type ResponseItemStockDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/stock/stock.service.js";
import * as readShared from "../../../modules/application/warehouse/stock/stock-read.shared.js";
import type { ItemStockSnapshotClient } from "../../../modules/application/warehouse/stock/stock-read.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../../fixtures/qc-warehouse.js";
import {
    ACTOR, cleanupItemStock, findRow, get, newItem, newWarehouse, postStock, query,
    restoreItem, setReserved, tokenWith, trashItem, type StockLine,
} from "./stock.fixture.js";

// GET /api/app/warehouse/stock/{fg,rm} (Daftar). Covers the live balance (item-stock-live BR1, BR5), BR20,
// BR35, BR40, AC1, AC6, AC27, AC59, AC60, AC63, the ADR 0013 window, and the query count of D09. Each describe owns
// its prefix and its Warehouses, so one search or filter sees only the rows of its own describe.
// The Daftar has no month: no request field, no response field, no last balance (README BR5).

const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const PATH = "/api/app/warehouse/stock/fg";

// The options of the interactive transaction that the service passes (isolation level, wait, timeout).
type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };

describe("GET /api/app/warehouse/stock/fg (Daftar, base data)", () => {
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
        await postStock(sbyId, [{ itemId: gor, itemType: "FG", delta: 10 }]);
        await postStock(cbbId, [
            { itemId: gor, itemType: "FG", delta: 4 },
            { itemId: abc, itemType: "FG", condition: "REJECT", delta: 2 },
        ]);
        await postStock(cbbId, [{ itemId: oct, itemType: "FG", delta: 6 }]);
        await postStock(sbyId, [{ itemId: delId, itemType: "FG", delta: 3 }]);
        await trashItem(delId);
        token = await tokenWith([FG_READ]);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    });

    const list = async (params: Record<string, string>): Promise<ResponseItemStockDTO> => {
        const res = await get(`${PATH}?${query({ search: P, ...params })}`, token);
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

    test("BR5: an item posted once shows its live balance with no last balance and no month", async () => {
        const res = await get(`${PATH}?${query({ search: P })}`, token);
        const data = (await res.json()).data;
        const row = findRow(ResponseItemStockSchema.parse(data).items, SKU.oct);

        expect(row.total_qty).toBe(6);
        expect(row.balances).toEqual([expect.objectContaining({ location_slug: CBB, good_qty: 6, total_qty: 6 })]);
        expect(data).not.toHaveProperty("period_month");
        for (const item of data.items) expect(item).not.toHaveProperty("last_balance");
    });

    test("BR5: an old link with period_month still loads and shows the live balance", async () => {
        const gor = findRow((await list({ period_month: "2026-01" })).items, SKU.gor);

        expect(gor.total_qty).toBe(14);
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

describe("GET /api/app/warehouse/stock/fg (Daftar, any item in any Warehouse)", () => {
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
        await postStock(sby, [{ itemId: ktb, itemType: "FG", delta: 12 }]);
        await postStock(prd, [{ itemId: ktb, itemType: "FG", delta: 12 }]);
        await postStock(sby, [{ itemId: fo, itemType: "RM", delta: 5 }]);
        fg = await tokenWith([FG_READ]);
        rm = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(A));

    test("AC27: an FG item shows in FG Warehouses and in a RAW_MATERIAL Warehouse, and an RM item shows at an FG Warehouse", async () => {
        const fgBody = ResponseItemStockSchema.parse((await (await get(`${PATH}?${query({ search: A })}`, fg)).json()).data);
        const rmBody = ResponseItemStockSchema.parse((await (await get(`/api/app/warehouse/stock/rm?${query({ search: A })}`, rm)).json()).data);

        const ktb = findRow(fgBody.items, SKU_KTB);
        expect(ktb.total_qty).toBe(24);
        expect(ktb.balances).toEqual(expect.arrayContaining([
            expect.objectContaining({ location_slug: `${A}gfg-sby`, total_qty: 12 }),
            expect.objectContaining({ location_slug: `${A}grm-prd`, total_qty: 12 }),
        ]));
        expect(findRow(rmBody.items, SKU_FO).balances).toEqual([expect.objectContaining({ location_slug: `${A}gfg-sby`, total_qty: 5 })]);
    });

    test("the FG route lists no RM item and the RM route lists no FG item", async () => {
        const fgBody = ResponseItemStockSchema.parse((await (await get(`${PATH}?${query({ search: A })}`, fg)).json()).data);
        const rmBody = ResponseItemStockSchema.parse((await (await get(`/api/app/warehouse/stock/rm?${query({ search: A })}`, rm)).json()).data);

        expect(fgBody.items.map((item) => item.sku)).not.toContain(SKU_FO);
        expect(rmBody.items.map((item) => item.sku)).not.toContain(SKU_KTB);
    });
});

describe("GET /api/app/warehouse/stock/rm (Daftar, live balance AC6)", () => {
    const V = "isv-";
    const SKU_FO = `${V}FO-AAA`;
    let token = "";

    beforeAll(async () => {
        await cleanupItemStock(V);
        const prd = await newWarehouse({ slug: `${V}grm-prd`, name: "ISV Produksi", types: ["RAW_MATERIAL"] });
        const fo = await newItem("RM", SKU_FO, `${V}Fo AAA`);
        await postStock(prd, [{ itemId: fo, itemType: "RM", delta: 15 }]);
        token = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(V));

    test("AC6: FO-AAA with GOOD 15 at grm-prd shows 15, with no month field and no last balance", async () => {
        const res = await get(`/api/app/warehouse/stock/rm?${query({ search: V })}`, token);
        expect(res.status).toBe(200);
        const data = (await res.json()).data;
        const row = findRow(ResponseItemStockSchema.parse(data).items, SKU_FO);

        expect(row.total_qty).toBe(15);
        expect(row.good_qty).toBe(15);
        expect(row.balances).toEqual([expect.objectContaining({ location_slug: `${V}grm-prd`, good_qty: 15, total_qty: 15 })]);
        expect(data).not.toHaveProperty("period_month");
        expect(data.items[0]).not.toHaveProperty("last_balance");
    });

    test("AC6: a second posting moves the same live row, so the Daftar shows the new sum", async () => {
        const prd = await prisma.warehouse.findUniqueOrThrow({ where: { slug: `${V}grm-prd` }, select: { id: true } });
        const fo = await prisma.item.findUniqueOrThrow({ where: { sku: SKU_FO }, select: { id: true } });
        await postStock(prd.id, [{ itemId: fo.id, itemType: "RM", delta: 2.5 }]);

        const res = await get(`/api/app/warehouse/stock/rm?${query({ search: V })}`, token);
        const row = findRow(ResponseItemStockSchema.parse((await res.json()).data).items, SKU_FO);

        expect(row.total_qty).toBe(17.5);
        expect(await prisma.itemStockBalance.count({ where: { item_id: fo.id } })).toBe(1);
    });
});

describe("GET /api/app/warehouse/stock/fg (Daftar, query count D09)", () => {
    const Q = "isq-";

    beforeAll(async () => {
        await cleanupItemStock(Q);
        const sby = await newWarehouse({ slug: `${Q}gfg-sby`, name: "ISQ Sidoarjo", types: ["FINISH_GOODS"] });
        const solo = await newItem("FG", `${Q}SOLO-01`, `${Q}Solo 01`);
        await postStock(sby, [{ itemId: solo, itemType: "FG", delta: 1 }]);
        const lines: StockLine[] = [];
        for (let index = 1; index <= 100; index++) {
            const id = await newItem("FG", `${Q}B-${String(index).padStart(3, "0")}`, `${Q}Bulk ${index}`);
            lines.push({ itemId: id, itemType: "FG", delta: 1 });
        }
        await postStock(sby, lines);
    });

    afterAll(() => cleanupItemStock(Q));

    // Counts the statements of one list read. The list runs in one transaction (I3), so the client runs the callback in
    // a real transaction and counts each call on its transaction client (countingTx, D09). The statement count must not
    // depend on the number of rows.
    const statementsOf = async (search: string, take: number): Promise<{ statements: number; rows: number }> => {
        let statements = 0;
        const counted: ItemStockSnapshotClient = {
            $transaction: (async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
                prisma.$transaction((tx) => callback(countingTx(tx, () => { statements += 1; })), options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
        };
        const body = await stockService.list("FG", QueryItemStockSchema.parse({ search, take }), counted);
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

describe("GET /api/app/warehouse/stock/fg (Daftar, live row per key, trashed Warehouse)", () => {
    const L = "ilb-";
    const SBY = `${L}gfg-sby`;
    const CBB = `${L}gfg-cbb`;
    const TRASH = `${L}gfg-trash`;
    const SKU = { zero: `${L}ZERO-01`, two: `${L}TWO-01`, trash: `${L}TRASH-01` };
    let token = "";

    beforeAll(async () => {
        await cleanupItemStock(L);
        const sby = await newWarehouse({ slug: SBY, name: "ILB Sidoarjo", types: ["FINISH_GOODS"] });
        const cbb = await newWarehouse({ slug: CBB, name: "ILB Cibubur", types: ["FINISH_GOODS"] });
        const trash = await newWarehouse({ slug: TRASH, name: "ILB Sampah", types: ["FINISH_GOODS"] });
        const zero = await newItem("FG", SKU.zero, `${L}Zero 01`);
        const two = await newItem("FG", SKU.two, `${L}Two 01`);
        const trashed = await newItem("FG", SKU.trash, `${L}Trash 01`);
        // ZERO-01 receives 5 and gives 5 out: its one live row ends at 0.
        await postStock(sby, [{ itemId: zero, itemType: "FG", delta: 5 }]);
        await postStock(sby, [{ itemId: zero, itemType: "FG", delta: -5 }]);
        // TWO-01 holds 5 at SBY and 2 at CBB.
        await postStock(sby, [{ itemId: two, itemType: "FG", delta: 5 }]);
        await postStock(cbb, [{ itemId: two, itemType: "FG", delta: 2 }]);
        // TRASH-01 holds 4 at SBY and 3 at a Warehouse that goes to Trash.
        await postStock(sby, [{ itemId: trashed, itemType: "FG", delta: 4 }]);
        await postStock(trash, [{ itemId: trashed, itemType: "FG", delta: 3 }]);
        await prisma.warehouse.update({ where: { slug: TRASH }, data: { deleted_at: new Date() } });
        token = await tokenWith([FG_READ]);
    });

    afterAll(() => cleanupItemStock(L));

    const daftarRow = async (sku: string) => {
        const res = await get(`${PATH}?${query({ search: L })}`, token);
        expect(res.status).toBe(200);
        return findRow(ResponseItemStockSchema.parse((await res.json()).data).items, sku);
    };

    test("BR5: an item that ended at zero shows 0 and keeps its row, with no last balance", async () => {
        const row = await daftarRow(SKU.zero);

        expect(row.total_qty).toBe(0);
        expect(row.balances).toEqual([expect.objectContaining({ location_slug: SBY, total_qty: 0 })]);
    });

    test("BR5: the total sums the live row of each Warehouse", async () => {
        const row = await daftarRow(SKU.two);

        expect(row.total_qty).toBe(7);
        expect(row.balances.map((balance) => balance.location_slug).sort()).toEqual([CBB, SBY]);
    });

    test("BR48: a row of a trashed Warehouse is not in the balances or the total", async () => {
        const row = await daftarRow(SKU.trash);

        expect(row.total_qty).toBe(4);
        expect(row.balances).toEqual([expect.objectContaining({ location_slug: SBY, total_qty: 4 })]);
    });
});

describe("GET /api/app/warehouse/stock/fg (Daftar, legacy stock rows, AC59)", () => {
    const G = "iag-";
    const SKU_NEW = `${G}NEW-01`;
    const LEGACY_CODE = `${G}LEG-01`;
    let token = "";
    let legacyId = "";

    beforeAll(async () => {
        await cleanupItemStock(G);
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: G } } });
        await newWarehouse({ slug: `${G}gfg-sby`, name: "IAG Sidoarjo", types: ["FINISH_GOODS"] });
        await newItem("FG", SKU_NEW, `${G}New 01`);
        const legacy = await prisma.finishGood.create({
            data: { code: LEGACY_CODE, slug: LEGACY_CODE.toLowerCase(), name: `${G}Leg 01`, updated_by: ACTOR },
        });
        legacyId = legacy.id;
        await prisma.fGStock.create({
            data: { fg_id: legacy.id, location_id: `${G}gfg-sby`, period_month: new Date("2026-11-01T00:00:00.000Z"), qty: 9, qty_before: 4, updated_by: ACTOR },
        });
        token = await tokenWith([FG_READ]);
    });

    afterAll(async () => {
        await cleanupItemStock(G);
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: G } } });
    });

    // Item stock rows of this prefix: balances and movements. The screen must not add any.
    const itemStockRows = async (): Promise<number> => {
        const [balances, movements] = await Promise.all([
            prisma.itemStockBalance.count({ where: { item: { sku: { startsWith: G } } } }),
            prisma.itemStockMovement.count({ where: { item: { sku: { startsWith: G } } } }),
        ]);
        return balances + movements;
    };

    test("AC59: a live item without item stock shows 0 and the first open creates no item stock row", async () => {
        expect(await itemStockRows()).toBe(0);

        const res = await get(`${PATH}?${query({ search: G })}`, token);
        expect(res.status).toBe(200);
        const row = findRow(ResponseItemStockSchema.parse((await res.json()).data).items, SKU_NEW);

        expect(row.total_qty).toBe(0);
        expect(row.balances).toEqual([]);
        expect(await itemStockRows()).toBe(0);
    });

    test("AC59: the old FG stock row stays unchanged after the screen opens", async () => {
        const before = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: legacyId } });

        const res = await get(`${PATH}?${query({ search: G })}`, token);
        expect(res.status).toBe(200);
        ResponseItemStockSchema.parse((await res.json()).data);

        const after = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: legacyId } });
        expect(await prisma.fGStock.count({ where: { fg_id: legacyId } })).toBe(1);
        expect(after.qty).toBe(9);
        expect(after.qty_before).toBe(4);
        expect(after.updated_at.getTime()).toBe(before.updated_at.getTime());
    });
});

// S7c1 (BR51, BR55, AC104, AC110): Dipesan, Tersedia, and Kurang of GOOD stock on the Daftar. Reservations are stored values
// of the balance row. The ledger entry point is covered by its own tests (T7), so this file sets the value on the test
// database. A shortage (Dipesan above on hand) has no S7c1 writer, so the row is set directly (AC104).
describe("GET /api/app/warehouse/stock/rm (Daftar, Dipesan, Tersedia, Kurang; BR51, BR55)", () => {
    const R = "isr-";
    const PRD = `${R}grm-prd`;
    const KDN = `${R}grm-kdn`;
    let QCW = QC_WAREHOUSE_SLUG; // the one QC Warehouse (BR35); beforeAll sets the slug ensureQcWarehouse returns
    const SKU = { aaa: `${R}FO-AAA`, two: `${R}FO-TWO`, qc: `${R}FO-QC`, hold: `${R}FO-HOLD`, mixed: `${R}FO-MIX` };
    let token = "";
    const ids: Record<string, string> = {};

    const reserve = (itemId: string, warehouseId: string, qty: number) => prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" },
        data: { reserved_qty: qty },
    });

    beforeAll(async () => {
        await cleanupItemStock(R);
        const prd = await newWarehouse({ slug: PRD, name: "ISR Produksi", types: ["RAW_MATERIAL"] });
        const kdn = await newWarehouse({ slug: KDN, name: "ISR Kedung", types: ["RAW_MATERIAL"] });
        const qcRow = await ensureQcWarehouse();
        QCW = qcRow.slug;
        const qcw = qcRow.id;
        for (const [key, sku] of Object.entries(SKU)) ids[key] = await newItem("RM", sku, `${R}${key}`);

        // AC110: GOOD 10, Dipesan 8, REJECT 3 at one Warehouse.
        await postStock(prd, [{ itemId: ids.aaa!, itemType: "RM", delta: 10 }, { itemId: ids.aaa!, itemType: "RM", condition: "REJECT", delta: 3 }]);
        await reserve(ids.aaa!, prd, 8);
        // N4: the first Warehouse is short (6 on hand, Dipesan 8), the second has room (10 on hand, Dipesan 4).
        await postStock(prd, [{ itemId: ids.two!, itemType: "RM", delta: 6 }]);
        await postStock(kdn, [{ itemId: ids.two!, itemType: "RM", delta: 10 }]);
        await reserve(ids.two!, prd, 8);
        await reserve(ids.two!, kdn, 4);
        // BR51: GOOD at the QC Warehouse is never Tersedia. GOOD 2 at a STANDARD Warehouse is.
        await postStock(qcw, [{ itemId: ids.qc!, itemType: "RM", delta: 5 }]);
        await postStock(prd, [{ itemId: ids.qc!, itemType: "RM", delta: 2 }]);
        // AC104: HOLD 5 is never Tersedia.
        await postStock(prd, [{ itemId: ids.hold!, itemType: "RM", condition: "HOLD", delta: 5 }]);
        // Two keys in one Warehouse and no reservation: GOOD 4, HOLD 1.
        await postStock(prd, [{ itemId: ids.mixed!, itemType: "RM", delta: 4 }, { itemId: ids.mixed!, itemType: "RM", condition: "HOLD", delta: 1 }]);
        token = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(R));

    const rows = async (params: Record<string, string> = {}) => {
        const res = await get(`/api/app/warehouse/stock/rm?${query({ search: R, ...params })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSchema.parse((await res.json()).data);
    };

    test("AC110: GOOD 10 with Dipesan 8 and REJECT 3 shows Dipesan 8, Tersedia 2, Kurang 0 on the row and on the Warehouse entry", async () => {
        const row = findRow((await rows()).items, SKU.aaa);

        expect(row).toMatchObject({ good_qty: 10, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 0, reject_qty: 3, total_qty: 13 });
        expect(row.balances).toEqual([expect.objectContaining({
            location_slug: PRD, good_qty: 10, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 0, reject_qty: 3,
        })]);
    });

    test("N4: a row adds the values of each Warehouse, it does not derive them from the summed totals", async () => {
        const row = findRow((await rows()).items, SKU.two);

        // Sum of totals would give on hand 16, Dipesan 12, Tersedia 4, Kurang 0. Per Warehouse: (0 + 6) and (2 + 0).
        expect(row).toMatchObject({ good_qty: 16, good_reserved_qty: 12, good_available_qty: 6, good_shortage_qty: 2 });
        expect(row.balances).toEqual(expect.arrayContaining([
            expect.objectContaining({ location_slug: PRD, good_qty: 6, good_reserved_qty: 8, good_available_qty: 0, good_shortage_qty: 2 }),
            expect.objectContaining({ location_slug: KDN, good_qty: 10, good_reserved_qty: 4, good_available_qty: 6, good_shortage_qty: 0 }),
        ]));
    });

    test("AC104: Kurang is Dipesan minus on hand when Dipesan is above on hand, and Tersedia is 0", async () => {
        const row = findRow((await rows({ location_slug: PRD })).items, SKU.two);

        expect(row).toMatchObject({ good_qty: 6, good_reserved_qty: 8, good_available_qty: 0, good_shortage_qty: 2 });
    });

    test("the Lokasi filter limits the sums to that Warehouse", async () => {
        const row = findRow((await rows({ location_slug: KDN })).items, SKU.two);

        expect(row).toMatchObject({ good_qty: 10, good_reserved_qty: 4, good_available_qty: 6, good_shortage_qty: 0 });
        expect(row.balances.map((balance) => balance.location_slug)).toEqual([KDN]);
    });

    test("BR51: GOOD at the QC Warehouse is on hand and never Tersedia", async () => {
        const row = findRow((await rows()).items, SKU.qc);

        expect(row).toMatchObject({ good_qty: 7, good_reserved_qty: 0, good_available_qty: 2, good_shortage_qty: 0 });
        expect(row.balances).toEqual(expect.arrayContaining([
            expect.objectContaining({ location_slug: QCW, good_qty: 5, good_available_qty: 0 }),
            expect.objectContaining({ location_slug: PRD, good_qty: 2, good_available_qty: 2 }),
        ]));
    });

    test("AC104: HOLD 5 alone gives Tersedia 0, and HOLD next to GOOD 4 does not add to Tersedia", async () => {
        const body = await rows();

        expect(findRow(body.items, SKU.hold)).toMatchObject({ good_qty: 0, hold_qty: 5, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
        expect(findRow(body.items, SKU.mixed)).toMatchObject({ good_qty: 4, hold_qty: 1, good_reserved_qty: 0, good_available_qty: 4, good_shortage_qty: 0 });
    });

    test("an item with no stock shows Dipesan, Tersedia, and Kurang as 0", async () => {
        await newItem("RM", `${R}FO-NEW`, `${R}new`);
        const row = findRow((await rows({ search: `${R}FO-NEW` })).items, `${R}FO-NEW`);

        expect(row).toMatchObject({ good_qty: 0, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
        expect(row.balances).toEqual([]);
    });

    test("the Kondisi filter REJECT shows no Dipesan, Tersedia, or Kurang", async () => {
        const row = findRow((await rows({ stock_condition: "REJECT" })).items, SKU.aaa);

        expect(row).toMatchObject({ good_qty: 0, reject_qty: 3, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
    });
});

describe("goodReservationOf (AC104, BR51 derived values)", () => {
    test("on hand 6 and Dipesan 8: Tersedia 0 and Kurang 2", () => {
        const value = readShared.goodReservationOf(6, 8, true);

        expect([value.reserved.toNumber(), value.available.toNumber(), value.shortage.toNumber()]).toEqual([8, 0, 2]);
    });

    test("on hand 10 and Dipesan 8: Tersedia 2 and Kurang 0", () => {
        const value = readShared.goodReservationOf("10", "8", true);

        expect([value.reserved.toNumber(), value.available.toNumber(), value.shortage.toNumber()]).toEqual([8, 2, 0]);
    });

    test("on hand equal to Dipesan: Tersedia 0 and Kurang 0, and RM keeps two decimals", () => {
        const equal = readShared.goodReservationOf("2.5", "2.5", true);
        const decimals = readShared.goodReservationOf("10.75", "2.5", true);

        expect([equal.available.toNumber(), equal.shortage.toNumber()]).toEqual([0, 0]);
        expect([decimals.available.toNumber(), decimals.shortage.toNumber()]).toEqual([8.25, 0]);
    });

    test("a Warehouse that is not STANDARD adds 0 to all three values", () => {
        const value = readShared.goodReservationOf(5, 0, false);

        expect([value.reserved.toNumber(), value.available.toNumber(), value.shortage.toNumber()]).toEqual([0, 0, 0]);
    });
});

describe("GET /api/app/warehouse/stock/rm (Daftar, balance read count F5)", () => {
    const F = "isf-";

    beforeAll(async () => {
        await cleanupItemStock(F);
        const prd = await newWarehouse({ slug: `${F}grm-prd`, name: "ISF Produksi", types: ["RAW_MATERIAL"] });
        const solo = await newItem("RM", `${F}SOLO-01`, `${F}Solo 01`);
        await postStock(prd, [{ itemId: solo, itemType: "RM", delta: 1 }]);
        const lines: StockLine[] = [];
        for (let index = 1; index <= 25; index++) {
            const id = await newItem("RM", `${F}B-${String(index).padStart(2, "0")}`, `${F}Bulk ${index}`);
            lines.push({ itemId: id, itemType: "RM", delta: 2 });
        }
        await postStock(prd, lines);
    });

    afterAll(() => cleanupItemStock(F));

    test("F5: the page balance read runs the same number of times for 1 item and for 25 items", async () => {
        const spy = spyOn(readShared, "readItemStockPageBalances");
        try {
            spy.mockClear();
            const one = await stockService.list("RM", QueryItemStockSchema.parse({ search: `${F}SOLO`, take: 25 }));
            const callsForOne = spy.mock.calls.length;
            spy.mockClear();
            const many = await stockService.list("RM", QueryItemStockSchema.parse({ search: `${F}B-`, take: 25 }));
            const callsForMany = spy.mock.calls.length;

            expect(one.items).toHaveLength(1);
            expect(many.items).toHaveLength(25);
            expect(callsForOne).toBeGreaterThan(0);
            expect(callsForMany).toBe(callsForOne);
        } finally {
            spy.mockRestore();
        }
    });
});

// S7e (BR66, BR75, AC126, AC142): REJECT and RETURN per item with their Dipesan and Sisa. RETURN is never Tersedia.
describe("GET /api/app/warehouse/stock/fg (Daftar, Gudang Reject and Gudang Return, S7e)", () => {
    const S = "s7el-";
    const SBY = `${S}gfg-sby`;
    const GOR = `${S}GOR-30`;
    const REJ = `${S}REJ-40`;
    let token = "";

    beforeAll(async () => {
        await cleanupItemStock(S);
        const sby = await newWarehouse({ slug: SBY, name: "S7EL Sidoarjo", types: ["FINISH_GOODS"] });
        const gor = await newItem("FG", GOR, `${S}Gor 30`);
        const rej = await newItem("FG", REJ, `${S}Rej 40`);
        await postStock(sby, [{ itemId: gor, itemType: "FG", delta: 7 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "RETURN", delta: 3 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "REJECT", delta: 4 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "RETURN", delta: 1 }]);
        await setReserved(gor, sby, "GOOD", 4);
        await setReserved(rej, sby, "REJECT", 3);
        token = await tokenWith([FG_READ]);
    });

    afterAll(async () => {
        await cleanupItemStock(S);
    });

    const list = async (params: Record<string, string>): Promise<ResponseItemStockDTO> => {
        const res = await get(`${PATH}?${query({ search: S, ...params })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSchema.parse((await res.json()).data);
    };

    test("AC126: GOR-30 has GOOD Tersedia 3, and RETURN 3 and REJECT 2 add nothing to Tersedia", async () => {
        const gor = findRow((await list({})).items, GOR);

        expect(gor).toMatchObject({
            good_qty: 7, good_reserved_qty: 4, good_available_qty: 3,
            return_qty: 3, return_reserved_qty: 0, return_available_qty: 3,
            reject_qty: 2, reject_reserved_qty: 0, reject_available_qty: 2,
            total_qty: 12,
        });
    });

    test("AC142: REJ-40 shows Gudang Reject 4 with Dipesan 3, and Gudang Return 1 with Dipesan 0", async () => {
        const rej = findRow((await list({})).items, REJ);

        expect(rej).toMatchObject({
            reject_qty: 4, reject_reserved_qty: 3, reject_available_qty: 1,
            return_qty: 1, return_reserved_qty: 0, return_available_qty: 1,
            total_qty: 5,
        });
    });

    test("AC142: the balance row of the Warehouse holds the same RETURN and REJECT values", async () => {
        const gor = findRow((await list({})).items, GOR);

        expect(gor.balances).toEqual([expect.objectContaining({ location_slug: SBY, return_qty: 3, reject_qty: 2, total_qty: 12 })]);
    });

    test("BR75: the Kondisi filter RETURN keeps the items with RETURN above 0 and their RETURN quantity", async () => {
        const body = await list({ stock_condition: "RETURN" });

        expect(body.items.map((item) => item.sku)).toEqual([GOR, REJ]);
        expect(findRow(body.items, GOR)).toMatchObject({ return_qty: 3, total_qty: 3 });
        expect(findRow(body.items, REJ)).toMatchObject({ return_qty: 1, total_qty: 1 });
    });
});
