import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryItemStockTabSchema } from "@erp/shared/warehouse/stock/tab/tab.schema";
import prisma from "../../../config/prisma.js";
import * as tabService from "../../../modules/application/warehouse/stock/tab/tab.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../../fixtures/qc-warehouse.js";
import {
    cleanupItemStock, findRow, newItem, newWarehouse, postStock, restoreItem, setReserved, trashItem,
} from "./stock.fixture.js";

// Detail Gudang tab "Stok" of item stock: the service (docs/modules/warehouse/item-stock/api.md → Tab).
// Covers the live balance (item-stock-live BR5, AC7), BR24 (scope, AB4), BR27 (any item in any Warehouse, AC27),
// BR33 (both item types, AC36), BR40 (trashed item hidden; trashed or system Warehouse answers 404), include_zero,
// the totals of the filtered set, the page window (AC36 API part), and the statement count of D09.
// The tab has no month: no query field and no response field.

const P = "ist-";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const TRS = `${P}gfg-trs`;
const BULK = `${P}gfg-bulk`;
const ALL: WarehouseScope = { all: true };
const ONLY_SBY: WarehouseScope = { all: false, slugs: [SBY] };

const tabQuery = (params: Record<string, string> = {}) => QueryItemStockTabSchema.parse(params);

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };
type Snapshot = { $transaction: unknown };

// A client that runs the callback in a real transaction. It counts the statements (countingTx, D09), records the
// transaction options and the settings the read leaves in the transaction, and runs a hook after the n-th `$queryRaw`.
const clientOf = (hooks: {
    onStatement?: () => void;
    seen?: { transactions: number; options: TxOptions[]; timeouts: string[]; readOnly: string[] };
    afterQuery?: { statement: number; run: () => Promise<void> };
}): Parameters<typeof tabService.readTab>[3] => ({
    $transaction: async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: TxOptions) => {
        if (hooks.seen) {
            hooks.seen.transactions += 1;
            hooks.seen.options.push(options);
        }
        return prisma.$transaction(async (tx) => {
            let queries = 0;
            const hooked = new Proxy(tx, {
                get(target, key) {
                    const value: unknown = Reflect.get(target, key, target);
                    if (typeof value !== "function") return value;
                    if (key !== "$queryRaw") return value.bind(target);
                    return async (...args: unknown[]) => {
                        const result = await Reflect.apply(value, target, args);
                        queries += 1;
                        if (hooks.afterQuery?.statement === queries) await hooks.afterQuery.run();
                        return result;
                    };
                },
            });
            const counted = hooks.onStatement ? countingTx(hooked, hooks.onStatement) : hooked;
            const result = await callback(counted);
            if (hooks.seen) {
                hooks.seen.timeouts.push((await tx.$queryRaw<Array<{ statement_timeout: string }>>`SHOW statement_timeout`)[0]!.statement_timeout);
                hooks.seen.readOnly.push((await tx.$queryRaw<Array<{ transaction_read_only: string }>>`SHOW transaction_read_only`)[0]!.transaction_read_only);
            }
            return result;
        }, options);
    },
} as Snapshot) as Parameters<typeof tabService.readTab>[3];

describe("item stock tab service (Detail Gudang, BR20, BR27, BR33, BR40)", () => {
    beforeAll(async () => {
        await cleanupItemStock(P);
        const sbyId = await newWarehouse({ slug: SBY, name: "IST Sidoarjo", types: ["FINISH_GOODS"] });
        const prdId = await newWarehouse({ slug: PRD, name: "IST Produksi", types: ["RAW_MATERIAL"] });
        await newWarehouse({ slug: TRS, name: "IST Sampah", types: ["FINISH_GOODS"] });
        const bulkId = await newWarehouse({ slug: BULK, name: "IST Bulk", types: ["FINISH_GOODS"] });

        const gor = await newItem("FG", `${P}GOR-30`, `${P}Gor 30`);
        const ktb = await newItem("FG", `${P}KTB-OTB`, `${P}Ktb Otb`);
        const abc = await newItem("FG", `${P}ABC-10`, `${P}Abc 10`);
        await newItem("FG", `${P}NEW-01`, `${P}New 01`);
        const del = await newItem("FG", `${P}DEL-01`, `${P}Del 01`);
        const fo = await newItem("RM", `${P}FO-AAA`, `${P}Fo Aaa`);

        await postStock(sbyId, [
            { itemId: gor, itemType: "FG", delta: 10 },
            { itemId: ktb, itemType: "FG", delta: 12 },
            { itemId: abc, itemType: "FG", condition: "REJECT", delta: 2 },
            { itemId: del, itemType: "FG", delta: 3 },
            { itemId: fo, itemType: "RM", delta: 5 },
        ]);
        await postStock(prdId, [
            { itemId: ktb, itemType: "FG", delta: 12 },
        ]);
        await trashItem(del);

        // 30 FG items with one unit each, for the page window (AC36 API part).
        const bulkLines = [];
        for (let index = 1; index <= 30; index += 1) {
            const id = await newItem("FG", `${P}BULK-${String(index).padStart(2, "0")}`, `${P}Bulk ${index}`);
            bulkLines.push({ itemId: id, itemType: "FG" as const, delta: 1 });
        }
        await postStock(bulkId, bulkLines);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    test("AC27: an FG item and an RM item show in the Warehouse where they hold stock, with their item_type", async () => {
        const result = await tabService.readTab(SBY, tabQuery(), ALL);

        expect(findRow(result.items, `${P}KTB-OTB`)).toMatchObject({ item_type: "FG", good_qty: 12, total_qty: 12 });
        expect(findRow(result.items, `${P}FO-AAA`)).toMatchObject({ item_type: "RM", good_qty: 5, total_qty: 5 });
    });

    test("AC27: the same FG item shows in a second Warehouse with its own balance", async () => {
        const result = await tabService.readTab(PRD, tabQuery(), ALL);

        expect(findRow(result.items, `${P}KTB-OTB`)).toMatchObject({ good_qty: 12 });
        expect(result.items.some((row) => row.sku === `${P}FO-AAA`)).toBe(false);
        expect(result.warehouse).toEqual({ slug: PRD, name: "IST Produksi" });
    });

    test("AC36 API part: 30 rows at 25 per page: page 2 holds 5 rows and the total is 30", async () => {
        const first = await tabService.readTab(BULK, tabQuery({ page: "1", take: "25", sortBy: "sku" }), ALL);
        const second = await tabService.readTab(BULK, tabQuery({ page: "2", take: "25", sortBy: "sku" }), ALL);

        expect(first.items).toHaveLength(25);
        expect(second.items).toHaveLength(5);
        expect(second.total).toBe(30);
        expect(second.page).toBe(2);
    });

    test("BR5: the tab has no month in its body, and an old link with period_month still shows the live balance", async () => {
        const plain = await tabService.readTab(SBY, tabQuery(), ALL);
        const oldLink = await tabService.readTab(SBY, tabQuery({ period_month: "2026-01" }), ALL);

        expect(plain).not.toHaveProperty("period_month");
        expect(findRow(oldLink.items, `${P}GOR-30`)).toMatchObject({ good_qty: 10, total_qty: 10 });
    });

    test("BR40: a trashed item is hidden from the tab; a restore shows it again", async () => {
        const hidden = await tabService.readTab(SBY, tabQuery({ include_zero: "true" }), ALL);
        expect(hidden.items.some((row) => row.sku === `${P}DEL-01`)).toBe(false);

        const rst = await newItem("FG", `${P}RST-01`, `${P}Rst 01`);
        const rstWarehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SBY }, select: { id: true } });
        await postStock(rstWarehouse.id, [{ itemId: rst, itemType: "FG", delta: 4 }]);
        await trashItem(rst);
        expect((await tabService.readTab(SBY, tabQuery(), ALL)).items.some((row) => row.sku === `${P}RST-01`)).toBe(false);

        await restoreItem(rst);
        const restored = await tabService.readTab(SBY, tabQuery(), ALL);
        expect(findRow(restored.items, `${P}RST-01`)).toMatchObject({ good_qty: 4 });
        // Trash it again so the later tests of this file see the same rows as before.
        await trashItem(rst);
    });

    test("BR40: a Warehouse in Trash answers 404", async () => {
        await prisma.warehouse.update({ where: { slug: TRS }, data: { deleted_at: new Date() } });

        await expect(tabService.readTab(TRS, tabQuery(), ALL)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await prisma.warehouse.update({ where: { slug: TRS }, data: { deleted_at: null } });
    });

    test("BR40: the system Warehouse Dalam Perjalanan answers 404", async () => {
        const inTransit = await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } });

        await expect(tabService.readTab(inTransit.slug, tabQuery(), ALL)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    });

    test("AB4: a Warehouse outside the scope answers 404 like a missing one", async () => {
        await expect(tabService.readTab(PRD, tabQuery(), ONLY_SBY)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        const inScope = await tabService.readTab(SBY, tabQuery(), ONLY_SBY);
        expect(inScope.items.length).toBeGreaterThan(0);
    });

    test("include_zero: an item with no stock in the Warehouse is hidden by default and listed with 0 when asked", async () => {
        const hidden = await tabService.readTab(SBY, tabQuery(), ALL);
        expect(hidden.items.some((row) => row.sku === `${P}NEW-01`)).toBe(false);

        const shown = await tabService.readTab(SBY, tabQuery({ include_zero: "true", search: "NEW-01" }), ALL);
        const zero = findRow(shown.items, `${P}NEW-01`);
        expect(zero).toMatchObject({ good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 });
        expect(zero.updated_at).toBeInstanceOf(Date);
    });

    test("totals sum the filtered set, not the page, and an item_type filter keeps one type", async () => {
        // Take 1 leaves two of the three FG rows out of the page. The totals must still hold all three.
        const result = await tabService.readTab(SBY, tabQuery({ item_type: "FG", take: "1" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}ABC-10`]);
        expect(result.total).toBe(3);
        expect(result.totals).toEqual({ total_good: 22, total_hold: 0, total_reject: 2, total_return: 0 });
    });

    test("sortBy total_qty desc orders the rows by their month total", async () => {
        const result = await tabService.readTab(SBY, tabQuery({ item_type: "FG", sortBy: "total_qty", sortOrder: "desc" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}KTB-OTB`, `${P}GOR-30`, `${P}ABC-10`]);
    });

    test("search matches the SKU of the item", async () => {
        const result = await tabService.readTab(SBY, tabQuery({ search: "GOR" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}GOR-30`]);
    });

    test("D09: the statement count does not depend on the number of rows, one row or 25", async () => {
        const measure = async (take: string): Promise<{ statements: number; rows: number }> => {
            let statements = 0;
            const result = await tabService.readTab(BULK, tabQuery({ take }), ALL, clientOf({ onStatement: () => { statements += 1; } }));
            return { statements, rows: result.items.length };
        };

        const one = await measure("1");
        const many = await measure("25");

        expect(one.rows).toBe(1);
        expect(many.rows).toBe(25);
        expect(one.statements).toBeGreaterThan(0);
        expect(many.statements).toBe(one.statements);
    });

    test("A05: the read runs on the client it is given, not on the module client", async () => {
        // The given client refuses the transaction. Only a read on the module client would answer.
        const refused = new Error("the read ran on the module client");
        const client = { $transaction: () => Promise.reject(refused) } as unknown as Parameters<typeof tabService.readTab>[3];

        await expect(tabService.readTab(SBY, tabQuery(), ALL, client)).rejects.toBe(refused);
    });

    test("L389: the Warehouse lookup, the page, and the totals run in one read-only RepeatableRead transaction with a statement_timeout", async () => {
        const seen = { transactions: 0, options: [] as TxOptions[], timeouts: [] as string[], readOnly: [] as string[] };

        await tabService.readTab(SBY, tabQuery(), ALL, clientOf({ seen }));

        expect(seen.transactions).toBe(1);
        expect(seen.options[0]?.isolationLevel).toBe(Prisma.TransactionIsolationLevel.RepeatableRead);
        expect(seen.timeouts).toEqual(["30s"]);
        expect(seen.readOnly).toEqual(["on"]);
    });

    test("L389: a posting that commits after the page is not in the totals of the same read", async () => {
        const walkId = await newItem("FG", `${P}SNAP-01`, `${P}Snap 01`);
        const sbyId = (await prisma.warehouse.findUniqueOrThrow({ where: { slug: SBY }, select: { id: true } })).id;
        await postStock(sbyId, [{ itemId: walkId, itemType: "FG", delta: 2 }]);
        const params = tabQuery({ search: "SNAP-01" });

        // `$queryRaw` statements of the read: 1 the page, 2 the totals. The posting commits after the page.
        const during = await tabService.readTab(SBY, params, ALL, clientOf({
            afterQuery: { statement: 1, run: () => postStock(sbyId, [{ itemId: walkId, itemType: "FG", delta: 5 }]) },
        }));

        expect(findRow(during.items, `${P}SNAP-01`).total_qty).toBe(2);
        expect(during.totals.total_good).toBe(2);
        const after = await tabService.readTab(SBY, params, ALL);
        expect(after.totals.total_good).toBe(7);
    });
});

// S7c1 (BR51, BR55, AC104, AC110): Dipesan, Tersedia, and Kurang of GOOD stock on the tab, for the Warehouse of the tab.
// The value of a reservation is set on the test database (the ledger entry point has its own tests, T7). A shortage has
// no S7c1 writer, so the row is set directly (AC104).
describe("item stock tab service (Dipesan, Tersedia, Kurang; BR51, BR55)", () => {
    const R = "itr-";
    const PRD = `${R}grm-prd`;
    const KDN = `${R}grm-kdn`;
    let QCW = QC_WAREHOUSE_SLUG; // the one QC Warehouse (BR35); beforeAll sets the slug ensureQcWarehouse returns
    const SKU = { aaa: `${R}FO-AAA`, short: `${R}FO-SHORT`, hold: `${R}FO-HOLD`, qc: `${R}FO-QC` };
    const ids: Record<string, string> = {};
    const warehouses: Record<string, string> = {};

    const reserve = (itemId: string, warehouseId: string, qty: number) => prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" },
        data: { reserved_qty: qty },
    });

    beforeAll(async () => {
        await cleanupItemStock(R);
        warehouses.prd = await newWarehouse({ slug: PRD, name: "ITR Produksi", types: ["RAW_MATERIAL"] });
        warehouses.kdn = await newWarehouse({ slug: KDN, name: "ITR Kedung", types: ["RAW_MATERIAL"] });
        const qcRow = await ensureQcWarehouse();
        QCW = qcRow.slug;
        warehouses.qcw = qcRow.id;
        for (const [key, sku] of Object.entries(SKU)) ids[key] = await newItem("RM", sku, `${R}${key}`);

        // AC110: GOOD 10, Dipesan 8, REJECT 3 at the first Warehouse. The second Warehouse holds its own GOOD 6, Dipesan 1.
        await postStock(warehouses.prd!, [
            { itemId: ids.aaa!, itemType: "RM", delta: 10 },
            { itemId: ids.aaa!, itemType: "RM", condition: "REJECT", delta: 3 },
            { itemId: ids.short!, itemType: "RM", delta: 6 },
            { itemId: ids.hold!, itemType: "RM", condition: "HOLD", delta: 5 },
        ]);
        await postStock(warehouses.kdn!, [{ itemId: ids.aaa!, itemType: "RM", delta: 6 }]);
        await postStock(warehouses.qcw!, [{ itemId: ids.qc!, itemType: "RM", delta: 5 }]);
        await reserve(ids.aaa!, warehouses.prd!, 8);
        await reserve(ids.aaa!, warehouses.kdn!, 1);
        await reserve(ids.short!, warehouses.prd!, 8);
    });

    afterAll(async () => {
        await cleanupItemStock(R);
    });

    test("AC110: the tab of the Warehouse shows GOOD 10, Dipesan 8, Tersedia 2, Kurang 0, and REJECT 3 with no Dipesan", async () => {
        const row = findRow((await tabService.readTab(PRD, tabQuery({ search: R }), ALL)).items, SKU.aaa);

        expect(row).toMatchObject({ good_qty: 10, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 0, reject_qty: 3, total_qty: 13 });
    });

    test("the tab shows the values of its own Warehouse only", async () => {
        const row = findRow((await tabService.readTab(KDN, tabQuery({ search: R }), ALL)).items, SKU.aaa);

        expect(row).toMatchObject({ good_qty: 6, good_reserved_qty: 1, good_available_qty: 5, good_shortage_qty: 0 });
    });

    test("AC104: Dipesan above on hand gives Tersedia 0 and Kurang 2", async () => {
        const row = findRow((await tabService.readTab(PRD, tabQuery({ search: R }), ALL)).items, SKU.short);

        expect(row).toMatchObject({ good_qty: 6, good_reserved_qty: 8, good_available_qty: 0, good_shortage_qty: 2 });
    });

    test("AC104: HOLD 5 is never Tersedia", async () => {
        const row = findRow((await tabService.readTab(PRD, tabQuery({ search: R }), ALL)).items, SKU.hold);

        expect(row).toMatchObject({ good_qty: 0, hold_qty: 5, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
    });

    test("BR51: GOOD at a QC Warehouse is never Tersedia", async () => {
        const row = findRow((await tabService.readTab(QCW, tabQuery({ search: R }), ALL)).items, SKU.qc);

        expect(row).toMatchObject({ good_qty: 5, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
    });

    // S4-2c T12 (BR37, AC63): the stock tab of Q shows GOOD and REJECT per item and Tersedia 0, also with a REJECT reservation
    // (a disposal draft, BR47, BR50) and with GOOD and REJECT of both item types.
    test("BR37: Q shows GOOD and REJECT per item, and Tersedia 0 for both, with a REJECT reservation of a disposal draft", async () => {
        const shr = await newItem("RM", `${R}SHR-10`, `${R}shr`);
        const ktp = await newItem("FG", `${R}KTP-GOR`, `${R}ktp`);
        await postStock(warehouses.qcw!, [
            { itemId: shr, itemType: "RM", delta: 1400 },
            { itemId: shr, itemType: "RM", condition: "REJECT", delta: 100 },
            { itemId: ktp, itemType: "FG", delta: 100 },
        ]);
        await prisma.itemStockBalance.updateMany({ where: { item_id: shr, warehouse_id: warehouses.qcw!, stock_condition: "REJECT" }, data: { reserved_qty: 40 } });

        const items = (await tabService.readTab(QCW, tabQuery({ search: R }), ALL)).items;

        expect(findRow(items, `${R}SHR-10`)).toMatchObject({
            item_type: "RM", good_qty: 1400, reject_qty: 100, good_available_qty: 0, reject_available_qty: 0, total_qty: 1500,
        });
        expect(findRow(items, `${R}KTP-GOR`)).toMatchObject({ item_type: "FG", good_qty: 100, reject_qty: 0, good_available_qty: 0, reject_available_qty: 0 });
    });

    test("an item with no stock in the Warehouse shows 0 in the three values when include_zero lists it", async () => {
        const row = findRow((await tabService.readTab(KDN, tabQuery({ search: SKU.hold, include_zero: "true" }), ALL)).items, SKU.hold);

        expect(row).toMatchObject({ good_qty: 0, good_reserved_qty: 0, good_available_qty: 0, good_shortage_qty: 0 });
    });
});

// S7e (BR66, BR75, AC126, AC142): the Detail Gudang tab shows REJECT and RETURN with Dipesan and Sisa, and their totals.
describe("item stock tab service (Gudang Reject and Gudang Return, S7e, AC126, AC142)", () => {
    const E = "ist7e-";
    const SBY_E = `${E}gfg-sby`;
    const GOR = `${E}GOR-30`;
    const REJ = `${E}REJ-40`;

    beforeAll(async () => {
        await cleanupItemStock(E);
        const sby = await newWarehouse({ slug: SBY_E, name: "IST7E Sidoarjo", types: ["FINISH_GOODS"] });
        const gor = await newItem("FG", GOR, `${E}Gor 30`);
        const rej = await newItem("FG", REJ, `${E}Rej 40`);
        await postStock(sby, [{ itemId: gor, itemType: "FG", delta: 7 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "RETURN", delta: 3 }]);
        await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "REJECT", delta: 2 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "REJECT", delta: 4 }]);
        await postStock(sby, [{ itemId: rej, itemType: "FG", condition: "RETURN", delta: 1 }]);
        await setReserved(gor, sby, "GOOD", 4);
        await setReserved(rej, sby, "REJECT", 3);
    });

    afterAll(async () => {
        await cleanupItemStock(E);
    });

    test("AC126: GOR-30 shows GOOD Tersedia 3, RETURN 3 with Sisa 3, and REJECT 2 with Sisa 2, and total 12", async () => {
        const row = findRow((await tabService.readTab(SBY_E, tabQuery({ search: E }), ALL)).items, GOR);

        expect(row).toMatchObject({
            good_qty: 7, good_reserved_qty: 4, good_available_qty: 3,
            reject_qty: 2, reject_reserved_qty: 0, reject_available_qty: 2,
            return_qty: 3, return_reserved_qty: 0, return_available_qty: 3,
            total_qty: 12,
        });
    });

    test("AC142: REJ-40 shows Gudang Reject 4 with Dipesan 3 and Sisa 1, and Gudang Return 1 with Dipesan 0", async () => {
        const row = findRow((await tabService.readTab(SBY_E, tabQuery({ search: E }), ALL)).items, REJ);

        expect(row).toMatchObject({
            reject_qty: 4, reject_reserved_qty: 3, reject_available_qty: 1,
            return_qty: 1, return_reserved_qty: 0, return_available_qty: 1,
            total_qty: 5,
        });
    });

    test("AC142: the totals of the filtered set add the REJECT and RETURN quantities of the Warehouse", async () => {
        const result = await tabService.readTab(SBY_E, tabQuery({ search: E }), ALL);

        expect(result.totals).toEqual({ total_good: 7, total_hold: 0, total_reject: 6, total_return: 4 });
    });
});
