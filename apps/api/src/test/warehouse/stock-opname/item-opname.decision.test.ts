import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse } from "../../../lib/item-stock-ledger.js";
import * as countModule from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as decisionService from "../../../modules/application/warehouse/stock-opname/decision/decision.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponsePostStockOpnameSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, createPlanRow, systemActor, type Person } from "./fixtures.js";

// Post, approve, and return of an ITEM opname (BR20, BR58, BR60, BR61; AC114, AC116, AC117, AC118, AB26). Real Postgres. Stock enters through
// the ledger; the opname runs through the count and decision services. `iodc-gfg-sby` plays FG-type gfg-sby, `iodc-grm-prd` plays RM-type grm-prd.

const P = "iodc-";
const PREFIX = "iodc";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const all: WarehouseScope = { all: true };
const ids = { sby: "", prd: "" };
const people = {} as Record<"pj" | "approver" | "both" | "lost" | "other", Person>;

async function cleanup() {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await cleanup();
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    people.approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    people.both = await createPerson(PREFIX, "both", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
    people.lost = await createPerson(PREFIX, "lost", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
    people.other = await createPerson(PREFIX, "other", ["warehouse:read", PERM.read, PERM.write]);
});

afterEach(cleanup);

afterAll(async () => {
    await cleanup();
    await cleanupRbacFixtures(PREFIX);
});

type Stock = { sku: string; type: "FG" | "RM"; qty: number; reserved?: number };
type Counts = Record<string, number>;
const key = () => randomUUID();
const itemIds = new Map<string, string>();

async function warehouses() {
    ids.sby = await newWarehouse({ slug: SBY, name: "IODC Gudang SBY", types: ["FINISH_GOODS"] });
    ids.prd = await newWarehouse({ slug: PRD, name: "IODC Gudang PRD", types: ["RAW_MATERIAL"] });
}

// A reservation is a booking of GOOD stock (Dipesan). It enters through the ledger before the opname starts, as a transfer does.
async function reserve(warehouseId: string, itemId: string, type: "FG" | "RM", qty: number) {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, [itemId]);
        await changeItemStockReservations(tx, [{ item_id: itemId, item_type: type, warehouse_id: warehouseId, stock_condition: "GOOD", reserve_delta: qty }]);
    });
}

type Started = { id: string; slug: string; document_number: string };

/** Items with GOOD stock (and Dipesan) at `warehouseId`, a PLANNED ITEM opname owned by `pjId`, then the real start. */
async function started(stocks: Stock[], options: { warehouseId?: string; pjId?: string; tolerance?: number } = {}): Promise<Started> {
    await warehouses();
    const warehouseId = options.warehouseId ?? ids.sby;
    const pjId = options.pjId ?? people.pj.id;
    for (const stock of stocks) {
        const itemId = await newItem(stock.type, `${P}${stock.sku}`, `IODC ${stock.sku}`);
        itemIds.set(stock.sku, itemId);
        await postStock(warehouseId, [{ itemId, itemType: stock.type, delta: stock.qty }]);
        if (stock.reserved) await reserve(warehouseId, itemId, stock.type, stock.reserved);
    }
    const opname = await createItemOpnameRow({ warehouseId, pjId, status: "PLANNED", tolerance: options.tolerance ?? 0 });
    const owner = Object.values(people).find((person) => person.id === pjId);
    await countModule.start(opname.slug, owner ? actorOf(owner) : systemActor, all);
    return opname;
}

const lineOf = (opnameId: string, sku: string) =>
    prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opnameId, item: { sku: `${P}${sku}` } } });

async function countAll(opname: Started, counts: Counts, actor = actorOf(people.pj)) {
    const items = [];
    for (const [sku, counted_qty] of Object.entries(counts)) items.push({ line_id: (await lineOf(opname.id, sku)).id, counted_qty });
    await countModule.saveCounts(opname.slug, { items }, actor, all);
    return countModule.finish(opname.slug, actor, all);
}

const statusOf = async (opnameId: string) => (await prisma.stockOpname.findUniqueOrThrow({ where: { id: opnameId } })).status;
const balanceOf = async (sku: string, warehouseId = ids.sby) => {
    const row = await prisma.itemStockBalance.findUniqueOrThrow({
        where: { item_id_warehouse_id_stock_condition: { item_id: itemIds.get(sku)!, warehouse_id: warehouseId, stock_condition: "GOOD" } },
    });
    return { qty: Number(row.qty), reserved: Number(row.reserved_qty), available: Number(row.qty) - Number(row.reserved_qty) };
};
const movementsOf = (opnameId: string) =>
    prisma.itemStockMovement.findMany({ where: { stock_opname_id: opnameId }, orderBy: { id: "asc" }, include: { item: { select: { sku: true } } } });
const sku = (value: string) => `${P}${value}`;

describe("approve of an ITEM opname (AC114, BR58)", () => {
    test("approve with count 8 of system 10 posts a GOOD movement of -2 that names the opname; on hand 8, Dipesan 6, Tersedia 2", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10, reserved: 6 }]);
        const detail = await countAll(opname, { a: 8 });
        expect(detail.status).toBe("WAITING_APPROVAL");
        expect((await lineOf(opname.id, "a")).system_qty.toNumber()).toBe(10);

        const result = await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all);

        expect(ResponsePostStockOpnameSchema.safeParse(result).success).toBe(true);
        expect(result).toMatchObject({ status: "POSTED", replayed: false, decisions: [{ type: "APPROVE", decided_by: { id: people.approver.id } }] });
        const moved = await movementsOf(opname.id);
        expect(moved).toHaveLength(1);
        expect(moved[0]).toMatchObject({
            stock_opname_id: opname.id, stock_condition: "GOOD", movement_type: "OUT", posting_group_id: opname.id,
            actor: people.approver.email, reason: `Stock Opname ${opname.document_number}`, stock_transfer_id: null,
        });
        expect([moved[0]!.qty.toNumber(), moved[0]!.qty_before.toNumber(), moved[0]!.qty_after.toNumber()]).toEqual([2, 10, 8]);
        expect(await balanceOf("a")).toEqual({ qty: 8, reserved: 6, available: 2 });
        const stored = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } });
        expect(stored).toMatchObject({ status: "POSTED", posted_by_id: people.approver.id, posting_group_id: opname.id });
        expect(stored.posted_at).not.toBeNull();
    });

    test("one posting writes every nonzero difference, FG and a surplus alike, and none for a zero difference (BR20)", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }, { sku: "b", type: "FG", qty: 4 }, { sku: "c", type: "FG", qty: 7 }]);
        await countAll(opname, { a: 8, b: 4, c: 9 });

        await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all);

        const moved = await movementsOf(opname.id);
        expect(moved.map((row) => [row.item.sku, row.movement_type, row.qty.toNumber()]).sort()).toEqual([[sku("a"), "OUT", 2], [sku("c"), "IN", 2]]);
        expect(new Set(moved.map((row) => row.posting_group_id))).toEqual(new Set([opname.id]));
        expect([(await balanceOf("a")).qty, (await balanceOf("b")).qty, (await balanceOf("c")).qty]).toEqual([8, 4, 9]);
    });

    test("an RM count keeps its two decimals", async () => {
        await warehouses();
        const rmId = await newItem("RM", sku("r"), "IODC r");
        itemIds.set("r", rmId);
        await postStock(ids.prd, [{ itemId: rmId, itemType: "RM", delta: 10.5 }]);
        const opname = await createItemOpnameRow({ warehouseId: ids.prd, pjId: people.pj.id, status: "PLANNED" });
        await countModule.start(opname.slug, actorOf(people.pj), all);
        await countAll(opname, { r: 8.25 });

        await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all);

        expect((await balanceOf("r", ids.prd)).qty).toBe(8.25);
        const moved = await movementsOf(opname.id);
        expect(moved.map((row) => [row.movement_type, row.qty.toNumber()])).toEqual([["OUT", 2.25]]);
    });

    test("a posting with no difference ends POSTED and writes no movement", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 5 }, { sku: "b", type: "FG", qty: 3 }]);
        await countAll(opname, { a: 5, b: 3 });
        expect(await statusOf(opname.id)).toBe("COUNTED");

        const result = await decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all);

        expect(result.status).toBe("POSTED");
        expect(await movementsOf(opname.id)).toHaveLength(0);
        expect([(await balanceOf("a")).qty, (await balanceOf("b")).qty]).toEqual([5, 3]);
        const stored = await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } });
        expect(stored).toMatchObject({ status: "POSTED", posting_group_id: opname.id });
    });

    test("approve replays the first result with replayed true and posts nothing twice; a new key after POSTED answers 409", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        await countAll(opname, { a: 8 });
        const idempotency_key = key();

        const first = await decisionService.approve(opname.slug, { idempotency_key }, actorOf(people.approver), all);
        const replay = await decisionService.approve(opname.slug, { idempotency_key }, actorOf(people.approver), all);

        expect(first.replayed).toBe(false);
        expect(replay).toMatchObject({ status: "POSTED", replayed: true });
        expect(await movementsOf(opname.id)).toHaveLength(1);
        expect((await balanceOf("a")).qty).toBe(8);
        await expect(decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });

    test("the same key from another actor answers 409 IDEMPOTENCY_CONFLICT and posts nothing", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        await countAll(opname, { a: 8 });
        const idempotency_key = key();
        await decisionService.approve(opname.slug, { idempotency_key }, actorOf(people.approver), all);

        await expect(decisionService.approve(opname.slug, { idempotency_key }, actorOf(people.both), all))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await movementsOf(opname.id)).toHaveLength(1);
    });

    test("answers 409 for another status and 404 outside the Warehouse scope, and posts nothing", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        await countAll(opname, { a: 8 });

        await expect(decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        await expect(decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), { all: false, slugs: [PRD] }))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(await movementsOf(opname.id)).toHaveLength(0);
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
    });
});

describe("PJ with the approve key (BR60, AC116, AB26)", () => {
    test("the PJ who holds the approve key approves its own opname outside tolerance, and the decision names the PJ", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }], { pjId: people.both.id });
        await countAll(opname, { a: 4 }, actorOf(people.both));
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");

        const result = await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.both), all);

        expect(result).toMatchObject({ status: "POSTED", decisions: [{ type: "APPROVE", decided_by: { id: people.both.id } }] });
        expect((await balanceOf("a")).qty).toBe(4);
        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: opname.id } })).posted_by_id).toBe(people.both.id);
    });

    test("the same PJ cannot return its own opname (403), and a key holder who is not the PJ returns it", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }], { pjId: people.both.id });
        await countAll(opname, { a: 4 }, actorOf(people.both));

        await expect(decisionService.returnToCounting(opname.slug, { note: "Hitung ulang" }, actorOf(people.both), all)).rejects.toMatchObject({ statusCode: 403 });
        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
        const returned = await decisionService.returnToCounting(opname.slug, { note: "Hitung ulang" }, actorOf(people.approver), all);

        expect(returned).toMatchObject({ status: "COUNTING", count_round: 2, decisions: [{ type: "RETURN", note: "Hitung ulang", decided_by: { id: people.approver.id } }] });
        expect(await movementsOf(opname.id)).toHaveLength(0);
    });

    test("a PJ without the approve key gets 403 on approve; a token that still lists the key is checked against the database", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }], { pjId: people.lost.id });
        await countAll(opname, { a: 4 }, actorOf(people.lost));
        const staleToken = actorOf(people.lost);
        const role = await prisma.account.findUniqueOrThrow({ where: { id: people.lost.id }, select: { role_id: true, role: { select: { permissions: true } } } });
        expect(staleToken.perms).toContain(PERM.approve);

        try {
            await prisma.role.update({ where: { id: role.role_id }, data: { permissions: role.role.permissions.filter((permission) => permission !== PERM.approve) } });
            await expect(decisionService.approve(opname.slug, { idempotency_key: key() }, staleToken, all)).rejects.toMatchObject({ statusCode: 403 });
            await expect(decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all)).rejects.toMatchObject({ statusCode: 403 });
        } finally {
            await prisma.role.update({ where: { id: role.role_id }, data: { permissions: role.role.permissions } });
        }

        expect(await statusOf(opname.id)).toBe("WAITING_APPROVAL");
        expect(await movementsOf(opname.id)).toHaveLength(0);
    });

    test("a replay of an approved opname with the same key answers 403 once the actor lost the approve key, and posts nothing twice", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }]);
        await countAll(opname, { a: 8 });
        const idempotency_key = key();
        const staleToken = actorOf(people.approver);
        await decisionService.approve(opname.slug, { idempotency_key }, staleToken, all);
        const role = await prisma.account.findUniqueOrThrow({ where: { id: people.approver.id }, select: { role_id: true, role: { select: { permissions: true } } } });

        try {
            await prisma.role.update({ where: { id: role.role_id }, data: { permissions: role.role.permissions.filter((permission) => permission !== PERM.approve) } });
            await expect(decisionService.approve(opname.slug, { idempotency_key }, staleToken, all)).rejects.toMatchObject({ statusCode: 403 });
        } finally {
            await prisma.role.update({ where: { id: role.role_id }, data: { permissions: role.role.permissions } });
        }

        expect(await movementsOf(opname.id)).toHaveLength(1);
        expect((await balanceOf("a")).qty).toBe(8);
        expect(await statusOf(opname.id)).toBe("POSTED");
    });

    test("a COUNTED opname still posts directly by its PJ and answers 403 for another write-key holder", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }], { tolerance: 20 });
        await countAll(opname, { a: 9 });
        expect(await statusOf(opname.id)).toBe("COUNTED");

        await expect(decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.other), all)).rejects.toMatchObject({ statusCode: 403 });
        const result = await decisionService.post(opname.slug, { idempotency_key: key() }, actorOf(people.pj), all);

        expect(result.status).toBe("POSTED");
        expect(result.decisions).toEqual([]);
        expect((await movementsOf(opname.id)).map((row) => row.qty.toNumber())).toEqual([1]);
        expect((await balanceOf("a")).qty).toBe(9);
    });

    test("a LEGACY opname keeps the rule: the PJ never approves it, with or without the approve key", async () => {
        await warehouses();
        const row = await createPlanRow({ warehouseId: ids.sby, pjId: people.both.id, status: "WAITING_APPROVAL" });

        // One active opname per Warehouse: the second LEGACY row sits at the other Warehouse.
        const systemOwned = await createPlanRow({ warehouseId: ids.prd, pjId: systemActor.id, status: "WAITING_APPROVAL" });

        await expect(decisionService.approve(row.slug, { idempotency_key: key() }, actorOf(people.both), all)).rejects.toMatchObject({ statusCode: 403 });
        await expect(decisionService.approve(systemOwned.slug, { idempotency_key: key() }, systemActor, all)).rejects.toMatchObject({ statusCode: 403 });
        expect([await statusOf(row.id), await statusOf(systemOwned.id)]).toEqual(["WAITING_APPROVAL", "WAITING_APPROVAL"]);
    });

    test("AB26: the initial count, the correction with reason and actor, the approver, and the movement stay readable", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10 }], { pjId: people.both.id });
        await countAll(opname, { a: 8 }, actorOf(people.both));
        const line = await lineOf(opname.id, "a");
        await countModule.correct(opname.slug, { idempotency_key: key(), reason: "Hitung ulang rak A", items: [{ line_id: line.id, counted_qty: 7 }] }, actorOf(people.both), all);

        await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.both), all);

        const stored = await lineOf(opname.id, "a");
        expect([stored.initial_counted_qty?.toNumber(), stored.counted_qty?.toNumber()]).toEqual([8, 7]);
        const corrections = await prisma.stockOpnameCountCorrection.findMany({ where: { stock_opname_id: opname.id } });
        expect(corrections).toHaveLength(1);
        expect(corrections[0]).toMatchObject({ reason: "Hitung ulang rak A", actor_id: people.both.id, stock_opname_item_id: line.id });
        expect([corrections[0]!.before_qty.toNumber(), corrections[0]!.corrected_qty.toNumber()]).toEqual([8, 7]);
        const decisions = await prisma.stockOpnameDecision.findMany({ where: { stock_opname_id: opname.id } });
        expect(decisions).toMatchObject([{ type: "APPROVE", decided_by_id: people.both.id }]);
        expect((await movementsOf(opname.id)).map((row) => [row.movement_type, row.qty.toNumber(), row.actor])).toEqual([["OUT", 3, people.both.email]]);
    });
});

describe("posting leaves the reservations alone (BR61, AC117, AC118)", () => {
    test("on hand 6 under Dipesan 8 (5 + 3) posts: Dipesan stays 8, Kurang is 2, and no transfer movement is written", async () => {
        // Dipesan 8 is T1 (5, in PACKING_LIST) plus T2 (3, a draft). The reservation is the only state of a transfer that the posting could touch.
        const opname = await started([{ sku: "a", type: "FG", qty: 10, reserved: 8 }]);
        await countAll(opname, { a: 6 });
        const before = await prisma.itemStockMovement.count({ where: { item_id: itemIds.get("a")! } });

        const result = await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all);

        expect(result.status).toBe("POSTED");
        const balance = await balanceOf("a");
        expect(balance).toEqual({ qty: 6, reserved: 8, available: -2 });
        expect(balance.reserved - balance.qty).toBe(2);
        expect(await prisma.itemStockMovement.count({ where: { item_id: itemIds.get("a")! } })).toBe(before + 1);
        expect(await prisma.itemStockMovement.count({ where: { item_id: itemIds.get("a")!, stock_transfer_id: { not: null } } })).toBe(0);
        expect(await movementsOf(opname.id)).toHaveLength(1);
    });

    test("a posting that raises on hand keeps the reservation too", async () => {
        const opname = await started([{ sku: "a", type: "FG", qty: 10, reserved: 6 }]);
        await countAll(opname, { a: 12 });

        await decisionService.approve(opname.slug, { idempotency_key: key() }, actorOf(people.approver), all);

        expect(await balanceOf("a")).toEqual({ qty: 12, reserved: 6, available: 6 });
    });
});
