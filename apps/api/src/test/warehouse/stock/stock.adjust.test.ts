import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse } from "../../../lib/item-stock-ledger.js";
import { adjust } from "../../../modules/application/warehouse/stock/stock.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../../fixtures/qc-warehouse.js";
import { cleanupOpnames, createItemOpnameRow, createLegacyPlanRow } from "../stock-opname/fixtures.js";
import { cleanupItemStock, newItem, newWarehouse, postStock, trashItem } from "./stock.fixture.js";

// Service tests of the adjust posting (docs/modules/warehouse/item-stock/api.md → Adjust body, BR2–BR5, BR9, BR27;
// item-stock-live README BR4, BR12). Real Postgres. Each assertion reads the balance and movement rows back from the
// tables (T07), not the response. The adjust has no month: the movement time is the posting time on the server.

const P = "isa-";
const EMAIL = "item-stock-adjust@test.local";
const SECOND_EMAIL = "item-stock-adjust-2@test.local";
const actor = { id: TEST_STAFF_ID, email: EMAIL };
const secondActor = { id: TEST_SUPERADMIN_ID, email: SECOND_EMAIL };
const FG_WH = `${P}gfg-sby`;
const RM_WH = `${P}grm-prd`;
let QC_WH = QC_WAREHOUSE_SLUG; // the one QC Warehouse (BR35); beforeAll sets the slug ensureQcWarehouse returns
const TRASH_WH = `${P}trash`;

type AdjustInput = {
    item_id: string;
    location_slug: string;
    mode: "IN" | "OUT";
    qty: number;
    reason: string;
    idempotency_key: string;
};

beforeAll(async () => {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
    await newWarehouse({ slug: FG_WH, name: "ISA Gudang FG", types: ["FINISH_GOODS"] });
    await newWarehouse({ slug: RM_WH, name: "ISA Gudang RM", types: ["RAW_MATERIAL"] });
    QC_WH = (await ensureQcWarehouse()).slug;
    const trashId = await newWarehouse({ slug: TRASH_WH, name: "ISA Gudang Sampah", types: ["FINISH_GOODS"] });
    await prisma.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
});

afterAll(async () => {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
});

async function freshItem(type: "FG" | "RM"): Promise<string> {
    const token = randomUUID().slice(0, 8);
    return newItem(type, `${P}${type.toLowerCase()}-${token}`, `ISA ${type} ${token}`);
}

const input = (itemId: string, over: Partial<AdjustInput> = {}): AdjustInput => ({
    item_id: itemId,
    location_slug: RM_WH,
    mode: "IN",
    qty: 5,
    reason: "Adjust",
    idempotency_key: randomUUID(),
    ...over,
});

// The live GOOD balance of one item at one Warehouse. Null when the key has no row.
async function balanceOf(itemId: string, slug: string): Promise<number | null> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, stock_condition: "GOOD", warehouse: { slug } },
    });
    return row ? Number(row.qty) : null;
}

// The adjust movements of one item. Seeded stock uses another reason, so these rows are the adjust postings only.
const adjustMovements = (itemId: string) =>
    prisma.itemStockMovement.findMany({ where: { item_id: itemId, reason: "Adjust" }, orderBy: { id: "asc" } });

describe("item stock adjust: posting (AC2, AC3, AC4)", () => {
    test("AC4: IN 5 of an RM item rises from 10 to 15 and writes one movement with the actor", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);

        const out = await adjust("RM", input(itemId), actor);

        expect(out.data.replayed).toBe(false);
        expect(out.data.movement).toMatchObject({
            item_id: itemId,
            location_slug: RM_WH,
            movement_type: "IN",
            qty: 5,
            qty_before: 10,
            qty_after: 15,
        });
        expect(out.data.movement).not.toHaveProperty("period_month");
        expect(await balanceOf(itemId, RM_WH)).toBe(15);
        const rows = await adjustMovements(itemId);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ actor: EMAIL, movement_type: "IN" });
        expect(out.data.movement.created_at.getTime()).toBe(rows[0]!.created_at.getTime());
        expect(Number(rows[0]!.qty_before)).toBe(10);
        expect(Number(rows[0]!.qty_after)).toBe(15);
    });

    test("AC4: OUT 4 of an RM item falls from 10 to 6 and writes one OUT movement", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);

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

describe("item stock adjust: live balance (AC6, BR3)", () => {
    test("BR3: OUT 6 against the live GOOD 10 leaves 4 on the one live row, and a second OUT 6 is refused", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);

        await adjust("RM", input(itemId, { mode: "OUT", qty: 6 }), actor);
        await expect(adjust("RM", input(itemId, { mode: "OUT", qty: 6 }), actor))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await balanceOf(itemId, RM_WH)).toBe(4);
        expect(await prisma.itemStockBalance.count({ where: { item_id: itemId } })).toBe(1);
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("AC6: OUT 11 against GOOD 10 is refused and the balance stays 10", async () => {
        const itemId = await freshItem("FG");
        await postStock(await warehouseId(FG_WH), [{ itemId, itemType: "FG", delta: 10 }]);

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
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 4 }]);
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

describe("item stock adjust: movement time and Warehouse (BR4, AC16, AC27)", () => {
    test("BR4: the movement time is the posting time on the server, with no month on the movement", async () => {
        const itemId = await freshItem("RM");
        const before = Date.now() - 2_000;

        const out = await adjust("RM", input(itemId), actor);

        const after = Date.now() + 2_000;
        const createdAt = out.data.movement.created_at.getTime();
        expect(createdAt).toBeGreaterThanOrEqual(before);
        expect(createdAt).toBeLessThanOrEqual(after);
        expect(out.data.movement).not.toHaveProperty("period_month");
    });

    test("BR1: two adjusts of one key move one live row and write two movements in posting order", async () => {
        const itemId = await freshItem("RM");

        const first = await adjust("RM", input(itemId, { qty: 3 }), actor);
        const second = await adjust("RM", input(itemId, { qty: 4 }), actor);

        expect(await prisma.itemStockBalance.count({ where: { item_id: itemId } })).toBe(1);
        expect(await balanceOf(itemId, RM_WH)).toBe(7);
        expect(second.data.movement.created_at.getTime()).toBeGreaterThanOrEqual(first.data.movement.created_at.getTime());
        expect(second.data.movement).toMatchObject({ qty_before: 3, qty_after: 7 });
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
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);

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

// Books GOOD stock of one item for a transfer draft (S7c1). Only the ledger writes reserved_qty (SOP 11), so the test goes through it.
async function reserveGood(itemId: string, slug: string, qty: number): Promise<void> {
    const id = await warehouseId(slug);
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, id);
        await lockItemStockItems(tx, [itemId]);
        await changeItemStockReservations(tx, [{ item_id: itemId, item_type: "RM", warehouse_id: id, stock_condition: "GOOD", reserve_delta: qty }]);
    }, { maxWait: 20_000, timeout: 30_000 });
}

const reservedOf = async (itemId: string, slug: string): Promise<number> => {
    const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId, stock_condition: "GOOD", warehouse: { slug } } });
    return Number(row.reserved_qty);
};

describe("item stock adjust: booked stock (AC107, BR53)", () => {
    test("AC107: GOOD 10 with Dipesan 8, an OUT 3 is refused with Tersedia 2; OUT 2 succeeds and on hand is 8", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);
        await reserveGood(itemId, RM_WH, 8);

        await expect(adjust("RM", input(itemId, { mode: "OUT", qty: 3 }), actor)).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [{ item_id: itemId, stock_condition: "GOOD", on_hand_qty: 10, reserved_qty: 8, available_qty: 2 }],
        });
        expect(await balanceOf(itemId, RM_WH)).toBe(10);
        expect(await adjustMovements(itemId)).toHaveLength(0);

        const out = await adjust("RM", input(itemId, { mode: "OUT", qty: 2 }), actor);

        expect(out.data.movement).toMatchObject({ movement_type: "OUT", qty: 2, qty_before: 10, qty_after: 8 });
        expect(await balanceOf(itemId, RM_WH)).toBe(8);
        expect(await reservedOf(itemId, RM_WH)).toBe(8);
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("an adjust IN never changes the reservation", async () => {
        const itemId = await freshItem("RM");
        await postStock(await warehouseId(RM_WH), [{ itemId, itemType: "RM", delta: 10 }]);
        await reserveGood(itemId, RM_WH, 8);

        await adjust("RM", input(itemId, { mode: "IN", qty: 5 }), actor);

        expect(await balanceOf(itemId, RM_WH)).toBe(15);
        expect(await reservedOf(itemId, RM_WH)).toBe(8);
    });
});

// S7c2 (README BR8, AC9): an active opname freezes the adjust at its Warehouse. The slug `isa-gfg-sby` plays the role of gfg-sby
// and `isa-gfg-cbb` the role of gfg-cbb. The ledger raises the 409 after its own replay check (flow.md → S7c2 Entries 1, 5).
describe("item stock adjust: freeze of an active opname (AC9, BR8)", () => {
    const OTHER_WH = `${P}gfg-cbb`;

    beforeAll(async () => {
        await newWarehouse({ slug: OTHER_WH, name: "ISA Gudang FG CBB", types: ["FINISH_GOODS"] });
    });

    afterEach(async () => {
        await cleanupOpnames(P);
    });

    const openOpname = async (status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL" | "POSTED" | "CANCELLED") =>
        createItemOpnameRow({ warehouseId: await warehouseId(FG_WH), pjId: TEST_SUPERADMIN_ID, status });

    test("AC9: an ITEM opname in COUNTING, COUNTED, or WAITING_APPROVAL refuses the adjust with 409 and writes nothing", async () => {
        const itemId = await freshItem("FG");
        await postStock(await warehouseId(FG_WH), [{ itemId, itemType: "FG", delta: 10 }]);
        const opname = await openOpname("COUNTING");

        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(adjust("FG", input(itemId, { location_slug: FG_WH, qty: 2 }), actor)).rejects.toMatchObject({
                statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN",
            });
            await expect(adjust("FG", input(itemId, { location_slug: FG_WH, mode: "OUT", qty: 2 }), actor)).rejects.toMatchObject({
                statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN",
            });
        }

        expect(await balanceOf(itemId, FG_WH)).toBe(10);
        expect(await adjustMovements(itemId)).toHaveLength(0);
    });

    test("AC9: the same adjust at another Warehouse succeeds, and after POSTED or CANCELLED it succeeds at the first one", async () => {
        const itemId = await freshItem("FG");
        const opname = await openOpname("COUNTING");

        await adjust("FG", input(itemId, { location_slug: OTHER_WH, qty: 3 }), actor);
        for (const status of ["POSTED", "CANCELLED"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await adjust("FG", input(itemId, { location_slug: FG_WH, qty: 1 }), actor);
        }

        expect(await balanceOf(itemId, OTHER_WH)).toBe(3);
        expect(await balanceOf(itemId, FG_WH)).toBe(2);
    });

    test("a LEGACY opname freezes the item adjust too", async () => {
        const itemId = await freshItem("FG");
        await createLegacyPlanRow({ warehouseId: await warehouseId(FG_WH), pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(adjust("FG", input(itemId, { location_slug: FG_WH }), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await balanceOf(itemId, FG_WH)).toBeNull();
    });

    test("a stored replay still answers under a freeze (api.md → S7c2)", async () => {
        const itemId = await freshItem("FG");
        const body = input(itemId, { location_slug: FG_WH, qty: 4 });
        const first = await adjust("FG", body, actor);
        await openOpname("COUNTING");

        const replay = await adjust("FG", body, actor);

        expect(replay.data.replayed).toBe(true);
        expect(replay.data.movement.id).toBe(first.data.movement.id);
        expect(await balanceOf(itemId, FG_WH)).toBe(4);
    });
});

// The id of a Warehouse by its slug, for the ledger seed helper.
async function warehouseId(slug: string): Promise<string> {
    const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug }, select: { id: true } });
    return row.id;
}
