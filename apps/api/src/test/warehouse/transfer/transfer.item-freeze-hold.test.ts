import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { warehouseRoleKeys } from "@erp/shared/rbac/warehouse-roles";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import { QueryStockTransferSchema, ResponseStockTransferSchema, type ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import type { TransferActor } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { MAKER, OTHER, TRF_PREFIX, cleanupTransferFixtures, itemBalance, seedItemStock, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";
import { PERM, cancelItemOpname, cleanupOpnames, cleanupRbacFixtures, createPerson, postItemOpname, postStartedItemOpname, startItemOpname, type Person } from "../stock-opname/fixtures.js";

// S7c2 freeze and shortage hold on ITEM transfers (BR57, BR61; AC112, AC113, AC117, AC118, AB24; transfer flow.md → S7c2).
// The freeze is an active ITEM opname at a side of the transfer (a real "Mulai hitung"). The hold comes from a real opname post
// that counts less than Dipesan: no balance is written by hand.

const PREFIX = "tfh";
const SYS: TransferActor = { id: "aaaaaaaa-0000-0000-0000-0000000000a9", email: "sys-tfh@test.local", perms: [], is_system: true };
const FROZEN = { statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" } as const;
const HELD = { statusCode: 409, code: "STOCK_TRANSFER_HELD" } as const;

let fx: TransferFixture;
let transit: { id: string };
let pj: Person;
let approver: Person;

async function clean() {
    await cleanupOpnames(TRF_PREFIX);
    await cleanupTransferFixtures();
    await resetTransferPolicy();
}

beforeEach(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    transit = await ensureSystemWarehouse();
    fx = await seedTransferFixture();
    pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
});
afterEach(async () => {
    await clean();
    await cleanupRbacFixtures(PREFIX);
});

const key = () => crypto.randomUUID();
const stock = (qty: number) => seedItemStock(fx.itemRm, "RM", fx.source.id, qty);
const lineIds = (t: ResponseStockTransferDTO) => (t.items ?? []).map((line) => line.id);
const draftBody = (qty: number) => ({
    entity_type: "RM" as const, source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug,
    items: [{ item_id: fx.itemRm.id, qty }], idempotency_key: key(),
});
const create = (qty: number) => transfers.create(draftBody(qty), MAKER);
const sourceBalance = () => itemBalance(fx.itemRm.id, fx.source.id);
const movements = () => prisma.itemStockMovement.count({ where: { item_id: { in: [fx.itemRm.id, fx.itemRm2.id] } } });
const transferMovements = () => prisma.itemStockMovement.count({ where: { item_id: fx.itemRm.id, stock_transfer_id: { not: null } } });
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, select: { version: true } })).version;

type State = "DRAFT" | "PACKING_LIST" | "PREPARED" | "PENDING_SEND_APPROVAL" | "READY_TO_SEND";

/** An ITEM transfer in `state` with `qty` requested, reserved, and (from PREPARED) prepared. No step up to here posts stock. */
async function toState(state: State, qty: number): Promise<ResponseStockTransferDTO> {
    let t = await create(qty);
    if (state === "DRAFT") return t;
    t = await transfers.submit(t.slug, { idempotency_key: key() }, MAKER);
    if (state === "PACKING_LIST") return t;
    t = await transfers.prepare(t.slug, { items: lineIds(t).map((line_id) => ({ line_id, prepared_qty: qty })), idempotency_key: key() }, MAKER);
    if (state === "PREPARED") return t;
    t = await transfers.requestSend(t.slug, { idempotency_key: key() }, MAKER);
    if (state === "PENDING_SEND_APPROVAL") return t;
    return transfers.approveSend(t.slug, { idempotency_key: key() }, OTHER);
}

/** What a refused step must leave alone: status, version, events, and the reserved and prepared quantity of each line. */
async function snap(slug: string) {
    const row = await prisma.stockTransfer.findUniqueOrThrow({ where: { slug }, include: { items: { orderBy: { id: "asc" } }, events: true } });
    return { status: row.status, version: row.version, events: row.events.length, lines: row.items.map((line) => [Number(line.reserved_qty), Number(line.prepared_qty)]) };
}

const reduce = (t: ResponseStockTransferDTO, target: number) =>
    transfers.reduceReservation(t.slug, { expected_version: t.version, reason: "Kurangi reservasi", lines: [{ line_id: lineIds(t)[0]!, reserved_qty: target }], idempotency_key: key() }, MAKER);
const cancel = (t: ResponseStockTransferDTO) => transfers.cancel(t.slug, { reason: "Batal", idempotency_key: key() }, MAKER);
const everything = () => QueryStockTransferSchema.parse({ take: 100 });

describe("AC112: an active opname at the source freezes create, edit, and every step that books it (BR57)", () => {
    test("create, edit, submit, prepare, request-send, approve-send, and send answer 409 STOCK_WAREHOUSE_FROZEN and change no data", async () => {
        await stock(20);
        const draft = await toState("DRAFT", 2);
        const packing = await toState("PACKING_LIST", 2);
        const prepared = await toState("PREPARED", 2);
        const pending = await toState("PENDING_SEND_APPROVAL", 2);
        const ready = await toState("READY_TO_SEND", 2);
        const all = [draft, packing, prepared, pending, ready];
        const before = await Promise.all(all.map((t) => snap(t.slug)));
        const balance = await sourceBalance();
        const moved = await movements();
        const count = await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } });
        const opname = await startItemOpname(fx.source.id, pj);
        const frozen = { ...FROZEN, message: expect.stringContaining(opname.document_number) };

        await expect(create(3)).rejects.toMatchObject(frozen);
        for (const qty of [3, 1]) {
            await expect(transfers.edit(draft.slug, { ...draftBody(qty), expected_version: draft.version }, MAKER)).rejects.toMatchObject(frozen);
        }
        await expect(transfers.submit(draft.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(frozen);
        await expect(transfers.prepare(packing.slug, { items: [{ line_id: lineIds(packing)[0]!, prepared_qty: 1 }], idempotency_key: key() }, MAKER)).rejects.toMatchObject(frozen);
        await expect(transfers.requestSend(prepared.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(frozen);
        await expect(transfers.approveSend(pending.slug, { idempotency_key: key() }, OTHER)).rejects.toMatchObject(frozen);
        await expect(transfers.send(ready.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(frozen);

        expect(await Promise.all(all.map((t) => snap(t.slug)))).toEqual(before);
        expect(await sourceBalance()).toEqual(balance);
        expect(await movements()).toBe(moved);
        expect(await prisma.stockTransfer.count({ where: { source_warehouse_id: fx.source.id } })).toBe(count);
    });

    test("Kurangi reservasi and Cancel with a reason pass, and change no on hand, no cutoff quantity, and no movement", async () => {
        await stock(20);
        const packing = await toState("PACKING_LIST", 6);
        const draft = await toState("DRAFT", 4);
        const opname = await startItemOpname(fx.source.id, pj);
        const cutoff = async () => Number((await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id, item_id: fx.itemRm.id } })).system_qty);
        const before = { qty: (await sourceBalance()).qty, cutoff: await cutoff(), moved: await movements() };

        const reduced = await reduce(packing, 3);
        const cancelled = await cancel(draft);

        expect(reduced.items?.[0]).toMatchObject({ requested_qty: 6, reserved_qty: 3 });
        expect(cancelled.status).toBe("CANCELLED");
        expect(await sourceBalance()).toEqual({ qty: 20, reserved: 3 });
        expect({ qty: (await sourceBalance()).qty, cutoff: await cutoff(), moved: await movements() }).toEqual(before);
        expect(before).toEqual({ qty: 20, cutoff: 20, moved: before.moved });
    });

    test("a frozen Warehouse that is not a side of the transfer blocks nothing", async () => {
        const unrelated = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}unrelated`, name: "TRF-T unrelated", type: ["RAW_MATERIAL"] }, select: { id: true } });
        await stock(20);
        await startItemOpname(unrelated.id, pj);

        const ready = await toState("READY_TO_SEND", 6);
        const sent = await transfers.send(ready.slug, { idempotency_key: key() }, MAKER);

        expect(sent.status).toBe("IN_TRANSIT");
        expect(await sourceBalance()).toEqual({ qty: 14, reserved: 0 });
    });

    test("the reject routes post no stock and pass a frozen source (ARC decision 3)", async () => {
        await stock(20);
        const pending = await toState("PENDING_SEND_APPROVAL", 5);
        await startItemOpname(fx.source.id, pj);

        const rejected = await transfers.rejectSend(pending.slug, { reason: "Perlu cek ulang", idempotency_key: key() }, OTHER);

        expect(rejected.status).toBe("PREPARED");
        expect(await sourceBalance()).toEqual({ qty: 20, reserved: 5 });
    });
});

describe("AC113: a frozen destination lets the transfer go through Send; its Receive waits (BR57)", () => {
    const receive = (sent: ResponseStockTransferDTO, qty = 6) =>
        transfers.saveReceipt(sent.slug, { items: [{ line_id: lineIds(sent)[0]!, qty }], expected_version: sent.version, idempotency_key: key() }, OTHER);

    test("Send posts, the receipt answers 409 while the opname is active, and the same receipt succeeds after POSTED", async () => {
        await stock(20);
        const ready = await toState("READY_TO_SEND", 6);
        const opname = await startItemOpname(fx.destination.id, pj);

        const sent = await transfers.send(ready.slug, { idempotency_key: key() }, MAKER);

        expect(sent.status).toBe("IN_TRANSIT");
        expect(await sourceBalance()).toEqual({ qty: 14, reserved: 0 });
        expect(await itemBalance(fx.itemRm.id, transit.id)).toEqual({ qty: 6, reserved: 0 });
        await expect(receive(sent)).rejects.toMatchObject({ ...FROZEN, message: expect.stringContaining(opname.document_number) });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: sent.slug } } })).toBe(0);

        await postStartedItemOpname(opname, { counts: {}, pj, approver });
        const saved = await receive(sent);
        const done = await transfers.approveReceipt(sent.slug, saved.receipts![0]!.id, { idempotency_key: key() }, MAKER);

        expect(done.status).toBe("COMPLETED");
        expect(await itemBalance(fx.itemRm.id, fx.destination.id)).toEqual({ qty: 6, reserved: 0 });
        expect(await itemBalance(fx.itemRm.id, transit.id)).toEqual({ qty: 0, reserved: 0 });
    });

    test("the receipt approval answers 409 while the destination is frozen, and posts nothing", async () => {
        await stock(20);
        const sent = await transfers.send((await toState("READY_TO_SEND", 6)).slug, { idempotency_key: key() }, MAKER);
        const saved = await receive(sent);
        const opname = await startItemOpname(fx.destination.id, pj);

        await expect(transfers.approveReceipt(sent.slug, saved.receipts![0]!.id, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(FROZEN);

        expect(await itemBalance(fx.itemRm.id, fx.destination.id)).toEqual({ qty: 0, reserved: 0 });
        expect(await itemBalance(fx.itemRm.id, transit.id)).toEqual({ qty: 6, reserved: 0 });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: sent.slug }, status: "PENDING_APPROVAL" } })).toBe(1);

        await cancelItemOpname(opname.slug, pj);
        expect((await transfers.approveReceipt(sent.slug, saved.receipts![0]!.id, { idempotency_key: key() }, MAKER)).status).toBe("COMPLETED");
    });

    test("every step before Send passes a frozen destination", async () => {
        await stock(20);
        await startItemOpname(fx.destination.id, pj);

        const ready = await toState("READY_TO_SEND", 2);

        expect(ready.status).toBe("READY_TO_SEND");
    });

    test("reject receipt, record loss, approve loss, and cancel of a waiting outcome pass a frozen destination; confirm return answers 409 at a frozen source", async () => {
        await stock(20);
        const sent = await transfers.send((await toState("READY_TO_SEND", 6)).slug, { idempotency_key: key() }, MAKER);
        const line = lineIds(sent)[0]!;
        const checked = await receive(sent, 2);
        const first = await startItemOpname(fx.destination.id, pj);

        const rejected = await transfers.rejectReceipt(sent.slug, checked.receipts![0]!.id, { reason: "Salah hitung", idempotency_key: key() }, MAKER);
        const recorded = await transfers.recordResolution(sent.slug, { line_id: line, kind: "LOSS", qty: 2, reason: "Rusak", expected_version: await versionOf(sent.slug), idempotency_key: key() }, MAKER);
        const loss = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: sent.slug }, kind: "LOSS" } });
        const lost = await transfers.approveLoss(sent.slug, loss.id, { idempotency_key: key() }, SYS);
        await transfers.recordResolution(sent.slug, { line_id: line, kind: "RETURN", qty: 2, reason: "Kembali", expected_version: await versionOf(sent.slug), idempotency_key: key() }, MAKER);
        const waiting = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: sent.slug }, kind: "RETURN" } });
        const cancelled = await transfers.cancelResolution(sent.slug, waiting.id, { idempotency_key: key() }, OTHER);

        expect([rejected.status, recorded.status, lost.status, cancelled.status]).toEqual(["IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT"]);
        await cancelItemOpname(first.slug, pj);
        await transfers.recordResolution(sent.slug, { line_id: line, kind: "RETURN", qty: 2, reason: "Kembali", expected_version: await versionOf(sent.slug), idempotency_key: key() }, MAKER);
        const waitingReturn = await prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug: sent.slug }, kind: "RETURN", status: "PENDING" } });
        await startItemOpname(fx.source.id, pj);

        await expect(transfers.confirmReturn(sent.slug, waitingReturn.id, { idempotency_key: key() }, OTHER)).rejects.toMatchObject(FROZEN);

        expect(await sourceBalance()).toEqual({ qty: 14, reserved: 0 });
        expect((await prisma.stockTransferResolution.findUniqueOrThrow({ where: { id: waitingReturn.id } })).status).toBe("PENDING");
    });
});

describe("the detail and the list read the freeze (frozen_sides, next_steps)", () => {
    test("frozen_sides names each frozen side with the opname; a blocked step stays in the detail with WAREHOUSE_FROZEN and leaves the list row", async () => {
        await stock(20);
        const ready = await toState("READY_TO_SEND", 2);
        expect((await transfers.detail(ready.slug, SYS)).frozen_sides).toEqual([]);
        const source = await startItemOpname(fx.source.id, pj);

        const one = await transfers.detail(ready.slug, SYS);
        const row = (await transfers.list(everything(), SYS)).items.find((item) => item.slug === ready.slug);

        expect(ResponseStockTransferSchema.safeParse(one).success).toBe(true);
        expect(one.frozen_sides).toEqual([{ side: "SOURCE", warehouse_name: expect.any(String), opname_slug: source.slug, document_number: source.document_number }]);
        expect(one.held).toBe(false);
        expect(one.next_steps?.map((step) => [step.code, step.can_act, step.reason])).toEqual([["SEND", false, "WAREHOUSE_FROZEN"]]);
        expect(row?.next_steps).toEqual([]);

        const destination = await startItemOpname(fx.destination.id, pj);
        const both = await transfers.detail(ready.slug, SYS);
        expect(both.frozen_sides?.map((side) => [side.side, side.opname_slug])).toEqual([["SOURCE", source.slug], ["DESTINATION", destination.slug]]);
    });
});

describe("AC117: a posting that counts less than Dipesan holds the transfers of the key (BR61)", () => {
    test("T1 (5) and T2 (3) keep their reservation under on hand 6; submit and prepare answer 409 STOCK_TRANSFER_HELD; Kurang is 2; lowering T2 to 1 ends both holds", async () => {
        await stock(10);
        const t1 = await toState("PACKING_LIST", 5);
        const t2 = await toState("DRAFT", 3);

        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 6 }, pj, approver });

        expect(await sourceBalance()).toEqual({ qty: 6, reserved: 8 });
        const rows = (await transfers.list(everything(), SYS)).items;
        expect(rows.find((row) => row.slug === t1.slug)?.held).toBe(true);
        expect(rows.find((row) => row.slug === t2.slug)?.held).toBe(true);
        const d1 = await transfers.detail(t1.slug, SYS);
        const d2 = await transfers.detail(t2.slug, SYS);
        expect([d1.held, d2.held]).toEqual([true, true]);
        expect([d1.items?.[0]?.reserved_qty, d2.items?.[0]?.reserved_qty]).toEqual([5, 3]);
        expect([d1.items?.[0]?.shortage_qty, d2.items?.[0]?.shortage_qty]).toEqual([2, 2]);
        expect(d1.next_steps?.map((step) => [step.code, step.can_act, step.reason])).toEqual([["PREPARE", false, "BOOKING_SHORTAGE"]]);
        expect(d2.next_steps?.map((step) => [step.code, step.can_act, step.reason])).toEqual([["SUBMIT", false, "BOOKING_SHORTAGE"]]);
        const before = [await snap(t1.slug), await snap(t2.slug)];

        const held = { ...HELD, details: [{ sku: fx.itemRm.sku, shortage_qty: 2 }] };
        await expect(transfers.submit(t2.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);
        await expect(transfers.prepare(t1.slug, { items: [{ line_id: lineIds(t1)[0]!, prepared_qty: 5 }], idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);

        expect([await snap(t1.slug), await snap(t2.slug)]).toEqual(before);
        expect(await sourceBalance()).toEqual({ qty: 6, reserved: 8 });

        await reduce(t2, 1);

        expect(await sourceBalance()).toEqual({ qty: 6, reserved: 6 });
        const after1 = await transfers.detail(t1.slug, SYS);
        const after2 = await transfers.detail(t2.slug, SYS);
        expect([after1.held, after2.held]).toEqual([false, false]);
        expect([after1.items?.[0]?.shortage_qty, after2.items?.[0]?.shortage_qty]).toEqual([0, 0]);
        expect((await transfers.prepare(t1.slug, { items: [{ line_id: lineIds(t1)[0]!, prepared_qty: 5 }], idempotency_key: key() }, MAKER)).status).toBe("PREPARED");
        expect((await transfers.submit(t2.slug, { idempotency_key: key() }, MAKER)).status).toBe("PACKING_LIST");
    });

    test("AB24: submit, prepare, request-send, approve-send, and send of a held transfer are refused; Cancel passes and ends the hold", async () => {
        await stock(20);
        const draft = await toState("DRAFT", 2);
        const packing = await toState("PACKING_LIST", 2);
        const prepared = await toState("PREPARED", 2);
        const pending = await toState("PENDING_SEND_APPROVAL", 2);
        const ready = await toState("READY_TO_SEND", 2);
        const all = [draft, packing, prepared, pending, ready];
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 4 }, pj, approver });
        const before = await Promise.all(all.map((t) => snap(t.slug)));
        const moved = await movements();
        const held = { ...HELD, details: [{ sku: fx.itemRm.sku, shortage_qty: 6 }] };

        await expect(transfers.submit(draft.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);
        await expect(transfers.prepare(packing.slug, { items: [{ line_id: lineIds(packing)[0]!, prepared_qty: 1 }], idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);
        await expect(transfers.requestSend(prepared.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);
        await expect(transfers.approveSend(pending.slug, { idempotency_key: key() }, OTHER)).rejects.toMatchObject(held);
        await expect(transfers.send(ready.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject(held);

        expect(await Promise.all(all.map((t) => snap(t.slug)))).toEqual(before);
        expect(await sourceBalance()).toEqual({ qty: 4, reserved: 10 });
        expect(await movements()).toBe(moved);
        expect(await transferMovements()).toBe(0);

        for (const t of [ready, pending, prepared]) expect((await cancel(t)).status).toBe("CANCELLED");

        expect(await sourceBalance()).toEqual({ qty: 4, reserved: 4 });
        expect((await transfers.submit(draft.slug, { idempotency_key: key() }, MAKER)).status).toBe("PACKING_LIST");
    });

    test("a held READY_TO_SEND transfer answers 409 at Send and keeps its stock; Send works once the key is covered again", async () => {
        await stock(10);
        const ready = await toState("READY_TO_SEND", 6);
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 3 }, pj, approver });

        await expect(transfers.send(ready.slug, { idempotency_key: key() }, MAKER)).rejects.toMatchObject({ ...HELD, details: [{ sku: fx.itemRm.sku, shortage_qty: 3 }] });
        expect(await transferMovements()).toBe(0);
        expect((await snap(ready.slug)).status).toBe("READY_TO_SEND");

        // A later opname that counts 10 raises on hand above Dipesan 6: the hold ends with no job and no write on the transfer.
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 10 }, pj, approver });
        expect((await transfers.detail(ready.slug, SYS)).held).toBe(false);
        expect((await transfers.send(ready.slug, { idempotency_key: key() }, MAKER)).status).toBe("IN_TRANSIT");
        expect(await sourceBalance()).toEqual({ qty: 4, reserved: 0 });
    });

    test("Kurangi reservasi passes the hold and lowers Dipesan", async () => {
        await stock(10);
        const t1 = await toState("PACKING_LIST", 5);
        await toState("DRAFT", 3);
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 6 }, pj, approver });

        const reduced = await reduce(t1, 3);

        expect(reduced.items?.[0]).toMatchObject({ reserved_qty: 3 });
        expect(await sourceBalance()).toEqual({ qty: 6, reserved: 6 });
    });

    test("a transfer on another key or Warehouse is not held", async () => {
        await stock(10);
        await seedItemStock(fx.itemRm2, "RM", fx.source.id, 10);
        const held = await toState("DRAFT", 8);
        const other = await transfers.create({ ...draftBody(2), items: [{ item_id: fx.itemRm2.id, qty: 2 }] }, MAKER);

        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 5 }, pj, approver });

        expect((await transfers.detail(held.slug, SYS)).held).toBe(true);
        const free = await transfers.detail(other.slug, SYS);
        expect([free.held, free.items?.[0]?.shortage_qty]).toEqual([false, 0]);
        expect((await transfers.submit(other.slug, { idempotency_key: key() }, MAKER)).status).toBe("PACKING_LIST");
    });
});

describe("edit of a held draft (flow.md → Edit of a held draft, ARC decision 7)", () => {
    test("a raise on a short key answers 409 STOCK_TRANSFER_HELD before the ledger; a line that keeps or lowers its reservation passes", async () => {
        await stock(10);
        await toState("PACKING_LIST", 5);
        const t2 = await toState("DRAFT", 3);
        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 6 }, pj, approver });
        const spy = spyOn(ledger, "changeItemStockReservations");
        spy.mockClear();
        try {
            // On hand 6, Dipesan 8, this draft holds 3: raising to 4 passes the available check (6 - 5 = 1) but raises the shortage.
            await expect(transfers.edit(t2.slug, { ...draftBody(4), expected_version: t2.version }, MAKER))
                .rejects.toMatchObject({ ...HELD, details: [{ sku: fx.itemRm.sku, shortage_qty: 2 }] });
            expect(spy).not.toHaveBeenCalled();
            expect(await sourceBalance()).toEqual({ qty: 6, reserved: 8 });
            expect(await snap(t2.slug)).toMatchObject({ version: t2.version, lines: [[3, 0]] });

            const kept = await transfers.edit(t2.slug, { ...draftBody(3), notes: "Catatan", expected_version: t2.version }, MAKER);
            expect(kept.items?.[0]).toMatchObject({ requested_qty: 3, reserved_qty: 3 });
            expect(await sourceBalance()).toEqual({ qty: 6, reserved: 8 });

            const lowered = await transfers.edit(t2.slug, { ...draftBody(2), expected_version: kept.version }, MAKER);
            expect(lowered.items?.[0]).toMatchObject({ requested_qty: 2, reserved_qty: 2 });
            expect(await sourceBalance()).toEqual({ qty: 6, reserved: 7 });
        } finally {
            spy.mockRestore();
        }
    });
});

describe("AC118: the posting changes no reservation and writes no transfer movement; the warning follows the access scope (BR31)", () => {
    test("no line changed, no transfer movement exists, and an actor without access to T1 gets neither the row, the detail, nor the warning", async () => {
        await stock(10);
        const t1 = await toState("PACKING_LIST", 5);
        await toState("DRAFT", 3);
        const away = await prisma.warehouse.create({ data: { slug: `${TRF_PREFIX}away`, name: "TRF-T away", type: ["RAW_MATERIAL"] }, select: { slug: true } });
        const stranger: TransferActor = { id: "aaaaaaaa-0000-0000-0000-0000000000b9", email: "stranger-tfh@test.local", perms: [...warehouseRoleKeys("staff"), `warehouse:read:${away.slug}`], is_system: false };
        const insider: TransferActor = { ...stranger, perms: [...warehouseRoleKeys("staff"), `warehouse:read:${fx.source.slug}`] };
        const lines = await snap(t1.slug);

        await postItemOpname({ warehouseId: fx.source.id, counts: { [fx.itemRm.id]: 6 }, pj, approver });

        expect(await snap(t1.slug)).toEqual(lines);
        expect(await transferMovements()).toBe(0);
        expect((await transfers.list(everything(), stranger)).items.map((row) => row.slug)).not.toContain(t1.slug);
        await expect(transfers.detail(t1.slug, stranger)).rejects.toMatchObject({ statusCode: 404 });
        const seen = await transfers.detail(t1.slug, insider);
        expect([seen.held, seen.items?.[0]?.shortage_qty]).toEqual([true, 2]);
    });
});
