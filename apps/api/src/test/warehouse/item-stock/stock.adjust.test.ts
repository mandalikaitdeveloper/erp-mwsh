import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { adjust } from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { cleanupItemStock, monthDate, monthKey, newItem, newWarehouse, postStock, trashItem } from "./stock.fixture.js";

// Service tests of the adjust posting (docs/modules/warehouse/item-stock/api.md → Adjust body, BR2–BR5, BR9, BR14,
// BR27). Real Postgres. Each assertion reads the balance and movement rows back from the tables (T07), not the response.

const P = "isa-";
const EMAIL = "item-stock-adjust@test.local";
const SECOND_EMAIL = "item-stock-adjust-2@test.local";
const actor = { id: TEST_STAFF_ID, email: EMAIL };
const secondActor = { id: TEST_SUPERADMIN_ID, email: SECOND_EMAIL };
const FG_WH = `${P}gfg-sby`;
const RM_WH = `${P}grm-prd`;
const QC_WH = `${P}gudang-qc`;
const TRASH_WH = `${P}trash`;

type AdjustInput = {
    item_id: string;
    location_slug: string;
    period_month: string;
    mode: "IN" | "OUT";
    qty: number;
    reason: string;
    idempotency_key: string;
};

beforeAll(async () => {
    await cleanupItemStock(P);
    await newWarehouse({ slug: FG_WH, name: "ISA Gudang FG", types: ["FINISH_GOODS"] });
    await newWarehouse({ slug: RM_WH, name: "ISA Gudang RM", types: ["RAW_MATERIAL"] });
    await newWarehouse({ slug: QC_WH, name: "ISA Gudang QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
    const trashId = await newWarehouse({ slug: TRASH_WH, name: "ISA Gudang Sampah", types: ["FINISH_GOODS"] });
    await prisma.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
});

afterAll(async () => {
    await cleanupItemStock(P);
});

async function freshItem(type: "FG" | "RM"): Promise<string> {
    const token = randomUUID().slice(0, 8);
    return newItem(type, `${P}${type.toLowerCase()}-${token}`, `ISA ${type} ${token}`);
}

const input = (itemId: string, over: Partial<AdjustInput> = {}): AdjustInput => ({
    item_id: itemId,
    location_slug: RM_WH,
    period_month: monthKey(0),
    mode: "IN",
    qty: 5,
    reason: "Adjust",
    idempotency_key: randomUUID(),
    ...over,
});

// The balance of one item, Warehouse, and GOOD month. Null when the month has no row.
async function balanceOf(itemId: string, slug: string, period: string = monthKey(0)): Promise<number | null> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, period_month: monthDate(period), warehouse: { slug } },
    });
    return row ? Number(row.qty) : null;
}

// The adjust movements of one item. Seeded stock uses another reason, so these rows are the adjust postings only.
const adjustMovements = (itemId: string) =>
    prisma.itemStockMovement.findMany({ where: { item_id: itemId, reason: "Adjust" }, orderBy: { id: "asc" } });

describe("item stock adjust: posting (AC2, AC3, AC4)", () => {
    test("AC4: IN 5 of an RM item rises from 10 to 15 and writes one movement with the actor", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(monthKey(0)), delta: 10 }]);

        const out = await adjust("RM", input(itemId), actor);

        expect(out.data.replayed).toBe(false);
        expect(out.data.movement).toMatchObject({
            item_id: itemId,
            location_slug: RM_WH,
            period_month: monthKey(0),
            movement_type: "IN",
            qty: 5,
            qty_before: 10,
            qty_after: 15,
        });
        expect(await balanceOf(itemId, RM_WH)).toBe(15);
        const rows = await adjustMovements(itemId);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ actor: EMAIL, movement_type: "IN" });
        expect(Number(rows[0]!.qty_before)).toBe(10);
        expect(Number(rows[0]!.qty_after)).toBe(15);
    });

    test("AC4: OUT 4 of an RM item falls from 10 to 6 and writes one OUT movement", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(monthKey(0)), delta: 10 }]);

        const out = await adjust("RM", input(itemId, { mode: "OUT", qty: 4 }), actor);

        expect(out.data.replayed).toBe(false);
        expect(out.data.movement).toMatchObject({ movement_type: "OUT", qty: 4, qty_before: 10, qty_after: 6 });
        expect(await balanceOf(itemId, RM_WH)).toBe(6);
        const rows = await adjustMovements(itemId);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ actor: EMAIL, movement_type: "OUT" });
        expect(Number(rows[0]!.qty)).toBe(4);
        expect(Number(rows[0]!.qty_before)).toBe(10);
        expect(Number(rows[0]!.qty_after)).toBe(6);
    });

    test("AC2: an adjust posts GOOD only; no HOLD or REJECT row is created", async () => {
        const itemId = await freshItem("FG");

        await adjust("FG", input(itemId, { location_slug: FG_WH }), actor);

        const rows = await prisma.itemStockBalance.findMany({ where: { item_id: itemId } });
        expect(rows.map((row) => row.stock_condition)).toEqual(["GOOD"]);
        const movements = await adjustMovements(itemId);
        expect(movements.map((row) => row.stock_condition)).toEqual(["GOOD"]);
    });

    test("AC3: RM IN 2.50 rises by 2.50", async () => {
        const itemId = await freshItem("RM");

        await adjust("RM", input(itemId, { qty: 2.5 }), actor);

        expect(await balanceOf(itemId, RM_WH)).toBe(2.5);
    });

    test("AC3: FG IN 2.5 is refused for its decimals and writes nothing", async () => {
        const itemId = await freshItem("FG");

        await expect(adjust("FG", input(itemId, { location_slug: FG_WH, qty: 2.5 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });

        expect(await adjustMovements(itemId)).toHaveLength(0);
        expect(await balanceOf(itemId, FG_WH)).toBeNull();
    });
});

describe("item stock adjust: balances and months (AC5, AC6)", () => {
    test("AC5: OUT 6 in the earlier month is refused when the later month would fall below 0", async () => {
        const itemId = await freshItem("RM");
        const earlier = monthKey(-1);
        const later = monthKey(0);
        // Earlier 10; the later month is 4 after its own OUT 6 (10 - 6). Both months are seeded through the ledger.
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(earlier), delta: 10 }]);
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(later), delta: -6 }]);

        await expect(adjust("RM", input(itemId, { period_month: earlier, mode: "OUT", qty: 6 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceOf(itemId, RM_WH, earlier)).toBe(10);
        expect(await balanceOf(itemId, RM_WH, later)).toBe(4);
        expect(await adjustMovements(itemId)).toHaveLength(0);
    });

    test("AC6: OUT 11 against GOOD 10 is refused and the balance stays 10", async () => {
        const itemId = await freshItem("FG");
        await postStock(await warehouseId(FG_WH), [{ itemId, itemType: "FG", period: monthDate(monthKey(0)), delta: 10 }]);

        await expect(adjust("FG", input(itemId, { location_slug: FG_WH, mode: "OUT", qty: 11 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceOf(itemId, FG_WH)).toBe(10);
    });
});

describe("item stock adjust: idempotency (AC10, AB2 in sequence)", () => {
    test("AC10: the same key twice posts once; the second answer equals the first and says replayed", async () => {
        const itemId = await freshItem("FG");
        const request = input(itemId, { location_slug: FG_WH, qty: 5 });

        const first = await adjust("FG", request, actor);
        const second = await adjust("FG", request, actor);

        expect(first.data.replayed).toBe(false);
        expect(second.data).toEqual({ ...first.data, replayed: true });
        expect(await adjustMovements(itemId)).toHaveLength(1);
        expect(await balanceOf(itemId, FG_WH)).toBe(5);
    });

    test("AC10: the same key with another qty is refused with IDEMPOTENCY_CONFLICT", async () => {
        const itemId = await freshItem("FG");
        const request = input(itemId, { location_slug: FG_WH, qty: 5 });
        await adjust("FG", request, actor);

        await expect(adjust("FG", { ...request, qty: 6 }, actor))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await adjustMovements(itemId)).toHaveLength(1);
        expect(await balanceOf(itemId, FG_WH)).toBe(5);
    });

    test("AC10: a replayed OUT answers the first movement when the balance is now 0", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(monthKey(0)), delta: 4 }]);
        const request = input(itemId, { mode: "OUT", qty: 4 });
        const first = await adjust("RM", request, actor);

        const replay = await adjust("RM", request, actor);

        expect(replay.data).toEqual({ ...first.data, replayed: true });
        expect(await balanceOf(itemId, RM_WH)).toBe(0);
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("AC10: the same key on the other item type is refused with IDEMPOTENCY_CONFLICT", async () => {
        const itemId = await freshItem("FG");
        const request = input(itemId, { location_slug: FG_WH, qty: 5 });
        await adjust("FG", request, actor);

        await expect(adjust("RM", request, actor))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("AC10: the key is scoped per actor; another actor's identical key posts its own movement", async () => {
        const itemId = await freshItem("FG");
        const request = input(itemId, { location_slug: FG_WH, qty: 5 });

        const mine = await adjust("FG", request, actor);
        const theirs = await adjust("FG", request, secondActor);

        expect(theirs.data.replayed).toBe(false);
        expect(theirs.data.movement.id).not.toBe(mine.data.movement.id);
        expect(await adjustMovements(itemId)).toHaveLength(2);
        expect(await balanceOf(itemId, FG_WH)).toBe(10);
    });
});

describe("item stock adjust: period and Warehouse (AC16, AC27)", () => {
    test("AC16: a month 7 months back is refused with STOCK_PERIOD_INVALID", async () => {
        const itemId = await freshItem("RM");

        await expect(adjust("RM", input(itemId, { period_month: monthKey(-7) }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_PERIOD_INVALID" });

        expect(await adjustMovements(itemId)).toHaveLength(0);
    });

    test("AC16: a month 6 months back is allowed", async () => {
        const itemId = await freshItem("RM");

        const out = await adjust("RM", input(itemId, { period_month: monthKey(-6) }), actor);

        expect(out.data.movement.period_month).toBe(monthKey(-6));
    });

    test("AC16: a month ahead of this month is refused with STOCK_PERIOD_INVALID", async () => {
        const itemId = await freshItem("RM");

        await expect(adjust("RM", input(itemId, { period_month: monthKey(1) }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_PERIOD_INVALID" });
    });

    test("AC16: an adjust at the QC Warehouse is refused with STOCK_LOCATION_INVALID", async () => {
        const itemId = await freshItem("RM");

        await expect(adjust("RM", input(itemId, { location_slug: QC_WH }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
    });

    test("AC16: an RM item takes IN 100 at the FG Warehouse gfg-sby", async () => {
        const itemId = await freshItem("RM");

        await adjust("RM", input(itemId, { location_slug: FG_WH, qty: 100 }), actor);

        expect(await balanceOf(itemId, FG_WH)).toBe(100);
    });

    test("AC27: FG and RM items post at both STANDARD Warehouse types; FG 2.5 is refused", async () => {
        const fg = await freshItem("FG");
        const rm = await freshItem("RM");

        await adjust("FG", input(fg, { location_slug: FG_WH, qty: 12 }), actor);
        await adjust("FG", input(fg, { location_slug: RM_WH, qty: 12 }), actor);
        await adjust("RM", input(rm, { location_slug: FG_WH, qty: 5 }), actor);

        expect(await balanceOf(fg, FG_WH)).toBe(12);
        expect(await balanceOf(fg, RM_WH)).toBe(12);
        expect(await balanceOf(rm, FG_WH)).toBe(5);
        await expect(adjust("FG", input(fg, { location_slug: FG_WH, qty: 2.5 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
    });
});

describe("item stock adjust: tampered quantity (AB3)", () => {
    test("AB3: delta 0, NaN, 3 decimals on RM, and a huge FG quantity are refused and post nothing", async () => {
        const fg = await freshItem("FG");
        const rm = await freshItem("RM");

        await expect(adjust("FG", input(fg, { location_slug: FG_WH, qty: 0 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await expect(adjust("FG", input(fg, { location_slug: FG_WH, qty: Number.NaN }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await expect(adjust("RM", input(rm, { qty: 2.505 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await expect(adjust("FG", input(fg, { location_slug: FG_WH, qty: 1e16 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await adjustMovements(fg)).toHaveLength(0);
        expect(await adjustMovements(rm)).toHaveLength(0);
    });
});

describe("item stock adjust: quantity sign", () => {
    test("a negative qty on IN is refused with STOCK_QTY_INVALID and does not post the negated delta", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", period: monthDate(monthKey(0)), delta: 10 }]);

        await expect(adjust("RM", input(itemId, { mode: "IN", qty: -5 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });

        expect(await balanceOf(itemId, RM_WH)).toBe(10);
        expect(await adjustMovements(itemId)).toHaveLength(0);
    });
});

describe("item stock adjust: refused targets (AB15 service part)", () => {
    test("the Warehouse in Trash is refused with STOCK_LOCATION_INVALID", async () => {
        const itemId = await freshItem("FG");

        await expect(adjust("FG", input(itemId, { location_slug: TRASH_WH }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await adjustMovements(itemId)).toHaveLength(0);
    });

    test("the system Dalam Perjalanan Warehouse is refused with STOCK_LOCATION_INVALID and writes no balance or movement", async () => {
        const transit = await ensureSystemWarehouse();
        const itemId = await freshItem("RM");

        await expect(adjust("RM", input(itemId, { location_slug: transit.slug }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await prisma.itemStockMovement.count({ where: { item_id: itemId } })).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("a Warehouse slug that does not exist is refused with STOCK_LOCATION_NOT_FOUND", async () => {
        const itemId = await freshItem("RM");

        await expect(adjust("RM", input(itemId, { location_slug: `${P}tidak-ada` }), actor))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
    });

    test("a trashed item is refused with STOCK_ITEM_NOT_FOUND and posts nothing", async () => {
        const itemId = await freshItem("FG");
        await trashItem(itemId);

        await expect(adjust("FG", input(itemId, { location_slug: FG_WH }), actor))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });

        expect(await adjustMovements(itemId)).toHaveLength(0);
    });

    test("an RM item on the FG route is refused with STOCK_ITEM_NOT_FOUND and posts nothing", async () => {
        const rm = await freshItem("RM");

        await expect(adjust("FG", input(rm, { location_slug: FG_WH }), actor))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });

        expect(await adjustMovements(rm)).toHaveLength(0);
    });

    test("an id that is no item answers 404 STOCK_ITEM_NOT_FOUND", async () => {
        await expect(adjust("RM", input(randomUUID(), { location_slug: RM_WH }), actor))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
    });
});

// The id of a Warehouse by its slug, for the ledger seed helper.
async function warehouseId(slug: string): Promise<string> {
    const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug }, select: { id: true } });
    return row.id;
}
