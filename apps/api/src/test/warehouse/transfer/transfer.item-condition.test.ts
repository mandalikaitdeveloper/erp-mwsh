import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { actorOf, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import type { StockTransferItemConditionDTO, RequestStockTransferDTO, ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";

// S7e item transfers with REJECT and RETURN lines (docs/modules/warehouse/item-stock/README.md BR71, AC137, AC138, AC143;
// flow.md → S7e → Transfer with REJECT and RETURN; plan N3). A line keeps its condition at every step. The reservation key
// holds the condition. The route of a REJECT/RETURN-only document runs in either direction.

const U = {
    maker: actorOf("cccccccc-0000-0000-0000-0000000011a1", "s7e-t11-maker@test.local"),
    preparer: actorOf("cccccccc-0000-0000-0000-0000000011a2", "s7e-t11-preparer@test.local"),
    approver: actorOf("cccccccc-0000-0000-0000-0000000011a3", "s7e-t11-approver@test.local"),
    sender: actorOf("cccccccc-0000-0000-0000-0000000011a4", "s7e-t11-sender@test.local"),
    receiver: actorOf("cccccccc-0000-0000-0000-0000000011a5", "s7e-t11-receiver@test.local"),
    checker: actorOf("cccccccc-0000-0000-0000-0000000011a6", "s7e-t11-checker@test.local"),
};

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
    fx = await seedTransferFixture();
    transit = await ensureSystemWarehouse();
});
afterEach(async () => {
    await cleanupTransferFixtures();
    await resetTransferPolicy();
});

type Condition = StockTransferItemConditionDTO;
type Line = { item: { id: string }; qty: number; condition?: Condition };

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const sjkt = () => fx.fgWarehouses.destination;
const sby = () => fx.fgWarehouses.source;
const body = (lines: Line[], over: Partial<RequestStockTransferDTO> = {}): RequestStockTransferDTO => ({
    entity_type: "FG", source_warehouse_slug: sby().slug, destination_warehouse_slug: sjkt().slug,
    items: lines.map((line) => ({ item_id: line.item.id, qty: line.qty, stock_condition: line.condition ?? "GOOD" })),
    idempotency_key: key(), ...over,
});

type ItemLine = NonNullable<ResponseStockTransferDTO["items"]>[number];
const itemIdOf = (line: ItemLine): string | undefined => ("id" in line.item ? line.item.id : undefined);
const lineOf = (detail: ResponseStockTransferDTO, item: { id: string }, condition: Condition = "GOOD") => {
    const found = (detail.items ?? []).find((line) => itemIdOf(line) === item.id && line.stock_condition === condition);
    if (!found) throw new Error(`no ${condition} line of item ${item.id}`);
    return found;
};

/** A reverse route: the FG Warehouse at the source is supplied from the RM Warehouse of the fixture (BR71). */
async function reverseRoute(): Promise<void> {
    await prisma.warehouseSupply.create({ data: { warehouse_id: sby().id, supplier_warehouse_id: fx.source.id } });
}

/** Takes a created draft through submit, prepare (per line), the send approval, and returns READY_TO_SEND. */
async function ready(created: ResponseStockTransferDTO, prepared: Array<{ item: { id: string }; condition?: Condition; qty: number }>): Promise<ResponseStockTransferDTO> {
    const packing = await transfers.submit(created.slug, act(), U.maker);
    const prep = await transfers.prepare(packing.slug, {
        items: prepared.map((entry) => ({ line_id: lineOf(packing, entry.item, entry.condition).id, prepared_qty: entry.qty })),
        expected_version: packing.version, idempotency_key: key(),
    }, U.preparer);
    const pending = await transfers.requestSend(prep.slug, act({ expected_version: prep.version }), U.preparer);
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
}
const sendIt = (t: ResponseStockTransferDTO) => transfers.send(t.slug, act({ expected_version: t.version }), U.sender);

/** Receipt of one line; the switch is on, so the receipt waits and the checker approves it. */
async function receive(t: ResponseStockTransferDTO, item: { id: string }, condition: Condition, qty: number): Promise<ResponseStockTransferDTO> {
    const saved = await transfers.saveReceipt(t.slug, {
        items: [{ line_id: lineOf(t, item, condition).id, qty }], expected_version: t.version, idempotency_key: key(),
    }, U.receiver);
    const waiting = await prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug: t.slug }, status: "PENDING_APPROVAL" } });
    return transfers.approveReceipt(saved.slug, waiting.id, act({ expected_version: saved.version }), U.checker);
}

const balance = (item: { id: string }, warehouseId: string, condition: Condition = "GOOD") => itemBalance(item.id, warehouseId, condition);
const count = (slug: string) => prisma.stockTransfer.count({ where: { source_warehouse: { slug } } });

describe("AC137: a REJECT line keeps its condition at every step (BR71)", () => {
    test("REJECT 3 of REJECT 5 at gfg-sby: the draft reserves REJECT, Send and receipt move REJECT, GOOD never changes", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");

        const created = await transfers.create(body([{ item: fx.itemFg, qty: 3, condition: "REJECT" }]), U.maker);
        expect(created.items?.[0]).toMatchObject({ stock_condition: "REJECT", requested_qty: 3, reserved_qty: 3 });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 3 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 0, reserved: 0 });

        const ready1 = await ready(created, [{ item: fx.itemFg, condition: "REJECT", qty: 3 }]);
        const sent = await sendIt(ready1);
        expect(sent).toMatchObject({ status: "IN_TRANSIT" });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 2, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id)).toEqual({ qty: 0, reserved: 0 });

        const done = await receive(sent, fx.itemFg, "REJECT", 3);
        expect(done).toMatchObject({ status: "COMPLETED" });
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 0, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id)).toEqual({ qty: 0, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 0, reserved: 0 });

        const moves = await prisma.itemStockMovement.findMany({ where: { stock_transfer: { slug: created.slug } } });
        expect(moves).toHaveLength(4);
        expect(moves.every((move) => move.stock_condition === "REJECT")).toBe(true);
    });

    test("one document mixes REJECT 3 and RETURN 2 of one FG item: each condition moves on its own balance", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        await seedItemStock(fx.itemFg, "FG", sby().id, 4, "RETURN");

        const created = await transfers.create(body([
            { item: fx.itemFg, qty: 3, condition: "REJECT" },
            { item: fx.itemFg, qty: 2, condition: "RETURN" },
        ]), U.maker);
        expect(created.items).toHaveLength(2);
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 3 });
        expect(await balance(fx.itemFg, sby().id, "RETURN")).toEqual({ qty: 4, reserved: 2 });

        const sent = await sendIt(await ready(created, [
            { item: fx.itemFg, condition: "REJECT", qty: 3 },
            { item: fx.itemFg, condition: "RETURN", qty: 2 },
        ]));
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 2, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id, "RETURN")).toEqual({ qty: 2, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id, "RETURN")).toEqual({ qty: 2, reserved: 0 });

        const done = await receive(sent, fx.itemFg, "RETURN", 2);
        await receive(done, fx.itemFg, "REJECT", 3);
        expect(await balance(fx.itemFg, sjkt().id, "RETURN")).toEqual({ qty: 2, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id)).toEqual({ qty: 0, reserved: 0 });
    });

    test("a difference returned to the source and a loss keep REJECT; GOOD stays at 0", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        const sent = await sendIt(await ready(await transfers.create(body([{ item: fx.itemFg, qty: 3, condition: "REJECT" }]), U.maker), [
            { item: fx.itemFg, condition: "REJECT", qty: 3 },
        ]));
        const received = await receive(sent, fx.itemFg, "REJECT", 1);
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 2, reserved: 0 });

        const line = lineOf(received, fx.itemFg, "REJECT").id;
        const returned = await transfers.recordResolution(received.slug, { line_id: line, kind: "RETURN", qty: 1, reason: "Kembali", expected_version: received.version, idempotency_key: key() }, U.receiver);
        const returnRow = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: returned.slug }, kind: "RETURN" } });
        const afterReturn = await transfers.confirmReturn(returned.slug, returnRow.id, act({ expected_version: returned.version }), U.sender);
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 3, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 1, reserved: 0 });

        const lost = await transfers.recordResolution(afterReturn.slug, { line_id: line, kind: "LOSS", qty: 1, reason: "Hilang", expected_version: afterReturn.version, idempotency_key: key() }, U.receiver);
        const lossRow = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: lost.slug }, kind: "LOSS" } });
        const closed = await transfers.approveLoss(lost.slug, lossRow.id, act({ expected_version: lost.version }), U.checker);
        expect(closed).toMatchObject({ status: "COMPLETED" });
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 0, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id, "REJECT")).toEqual({ qty: 1, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 0, reserved: 0 });
        expect(await balance(fx.itemFg, sjkt().id)).toEqual({ qty: 0, reserved: 0 });
    });
});

describe("AC138: a REJECT line above Sisa is refused whole (BR71, BR50)", () => {
    test("REJECT 6 against REJECT 5 at gfg-sby is refused with STOCK_INSUFFICIENT, and the GOOD line of the same draft holds nothing", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        await seedItemStock(fx.itemFg, "FG", sby().id, 10);

        await expect(transfers.create(body([
            { item: fx.itemFg, qty: 1 },
            { item: fx.itemFg, qty: 6, condition: "REJECT" },
        ]), U.maker)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await count(sby().slug)).toBe(0);
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 10, reserved: 0 });
    });

    test("an edit that raises REJECT 5 to 6 is refused and the reservation stays 5", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        const draft = await transfers.create(body([{ item: fx.itemFg, qty: 5, condition: "REJECT" }]), U.maker);

        await expect(transfers.edit(draft.slug, { ...body([{ item: fx.itemFg, qty: 6, condition: "REJECT" }]), expected_version: draft.version }, U.maker))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 5 });
    });

    test("an RM item with a RETURN line answers 400 STOCK_CONDITION_INVALID and writes nothing; a HOLD line answers 422", async () => {
        await seedItemStock(fx.itemRm, "RM", fx.source.id, 10);
        const rmBody = (condition: string) => ({
            entity_type: "RM" as const, source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
            items: [{ item_id: fx.itemRm.id, qty: 1, stock_condition: condition as Condition }], idempotency_key: key(),
        });

        await expect(transfers.create(rmBody("RETURN"), U.maker)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        expect(await count(fx.source.slug)).toBe(0);
        expect(await balance(fx.itemRm, fx.source.id)).toEqual({ qty: 10, reserved: 0 });

        await expect(transfers.create(rmBody("HOLD"), U.maker)).rejects.toMatchObject({ statusCode: 422 });
        expect(await count(fx.source.slug)).toBe(0);
    });
});

describe("AC143: a REJECT or RETURN document may use the supply route in either direction (BR71)", () => {
    test("gfg-sby is supplied from grm-prd: REJECT 2 from gfg-sby to grm-prd is accepted", async () => {
        await reverseRoute();
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");

        const created = await transfers.create(body([{ item: fx.itemFg, qty: 2, condition: "REJECT" }], { destination_warehouse_slug: fx.source.slug }), U.maker);
        expect(created).toMatchObject({ destination_warehouse: { slug: fx.source.slug } });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 2 });
    });

    test("the same route with GOOD 1 added is refused with STOCK_TRANSFER_ROUTE_INVALID, and nothing is reserved", async () => {
        await reverseRoute();
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        await seedItemStock(fx.itemFg, "FG", sby().id, 10);

        await expect(transfers.create(body([
            { item: fx.itemFg, qty: 2, condition: "REJECT" },
            { item: fx.itemFg, qty: 1 },
        ], { destination_warehouse_slug: fx.source.slug }), U.maker)).rejects.toMatchObject({
            statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID", message: "Gudang tujuan tidak dipasok dari gudang asal",
        });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 10, reserved: 0 });
    });

    test("gfg-jkt has no relation to grm-prd: REJECT 1 from gfg-jkt to grm-prd is refused with the REJECT/RETURN route text", async () => {
        await seedItemStock(fx.itemFg, "FG", sjkt().id, 1, "REJECT");

        await expect(transfers.create(body([{ item: fx.itemFg, qty: 1, condition: "REJECT" }], {
            source_warehouse_slug: sjkt().slug, destination_warehouse_slug: fx.source.slug,
        }), U.maker)).rejects.toMatchObject({
            statusCode: 400, code: "STOCK_TRANSFER_ROUTE_INVALID", message: "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal",
        });
        expect(await balance(fx.itemFg, sjkt().id, "REJECT")).toEqual({ qty: 1, reserved: 0 });
    });
});

describe("reservation key holds the condition (plan N3)", () => {
    test("a GOOD line and a REJECT line of one item reserve separately; Kurangi reservasi and Cancel release each condition", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 10);
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");

        const created = await transfers.create(body([
            { item: fx.itemFg, qty: 4 },
            { item: fx.itemFg, qty: 3, condition: "REJECT" },
        ]), U.maker);
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 10, reserved: 4 });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 3 });

        const reduced = await transfers.reduceReservation(created.slug, {
            lines: [{ line_id: lineOf(created, fx.itemFg, "REJECT").id, reserved_qty: 1 }],
            reason: "Kurangi reservasi REJECT", expected_version: created.version, idempotency_key: key(),
        }, U.maker);
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 1 });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 10, reserved: 4 });

        const cancelled = await transfers.cancel(reduced.slug, act({ expected_version: reduced.version, reason: "Batal" }), U.maker);
        expect(cancelled).toMatchObject({ status: "CANCELLED" });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 10, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 0 });
    });

    test("Send with REJECT prepared at 0 releases the REJECT reservation without a movement; GOOD posts", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 10);
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        const created = await transfers.create(body([
            { item: fx.itemFg, qty: 4 },
            { item: fx.itemFg, qty: 3, condition: "REJECT" },
        ]), U.maker);

        const sent = await sendIt(await ready(created, [
            { item: fx.itemFg, qty: 4 },
            { item: fx.itemFg, condition: "REJECT", qty: 0 },
        ]));
        expect(sent).toMatchObject({ status: "IN_TRANSIT" });
        expect(await balance(fx.itemFg, sby().id)).toEqual({ qty: 6, reserved: 0 });
        expect(await balance(fx.itemFg, sby().id, "REJECT")).toEqual({ qty: 5, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id, "REJECT")).toEqual({ qty: 0, reserved: 0 });
        expect(await balance(fx.itemFg, transit.id)).toEqual({ qty: 4, reserved: 0 });
    });
});

describe("item options and destination options (BR56, BR71)", () => {
    test("stock_condition REJECT returns the REJECT qty, reserved, and available; the good_* fields keep GOOD", async () => {
        await seedItemStock(fx.itemFg, "FG", sby().id, 5, "REJECT");
        await transfers.create(body([{ item: fx.itemFg, qty: 3, condition: "REJECT" }]), U.maker);

        const rejectOptions = await transfers.itemOptions({ source_warehouse_slug: sby().slug, entity_type: "FG", stock_condition: "REJECT", take: 25 }, U.maker);
        expect(rejectOptions.find((row) => row.item_id === fx.itemFg.id)).toMatchObject({
            qty: 5, reserved_qty: 3, available_qty: 2, good_qty: 0, good_reserved_qty: 0, good_available_qty: 0,
        });

        const goodOptions = await transfers.itemOptions({ source_warehouse_slug: sby().slug, entity_type: "FG", take: 25 }, U.maker);
        expect(goodOptions.map((row) => row.item_id)).not.toContain(fx.itemFg.id);
    });

    test("destination options mark SUPPLY rows and REVERSE rows", async () => {
        await reverseRoute();

        const options = await transfers.warehouseOptions({ purpose: "destination", source_warehouse: sby().slug }, U.maker);
        expect(options.find((row) => row.slug === sjkt().slug)).toMatchObject({ route: "SUPPLY" });
        expect(options.find((row) => row.slug === fx.source.slug)).toMatchObject({ route: "REVERSE" });
    });
});
