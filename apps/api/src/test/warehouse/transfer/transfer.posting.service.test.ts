import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { transfers, rawTransfers } from "../../fixtures/transfer-api.js";
import { changePolicy } from "../../../modules/application/warehouse/transfer/policy/policy.service.js";
import type { ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import {
    actorOf, cleanupTransferFixtures, newLegacyTransfer, seedFgStock, seedRmStock, seedTransferFixture, type TransferFixture,
} from "../../fixtures/transfer.js";
import { serverPeriod } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";

// Actors by role. The permission keys are checked by the routes; the actor rules (BR6, BR13, BR17) live here.
const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-000000000001", "u1-maker@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-000000000002", "u2-approver@test.local"),
    receiver: actorOf("bbbbbbbb-0000-0000-0000-000000000003", "u3-receiver@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-000000000004", "u4-preparer@test.local"),
    editor: actorOf("bbbbbbbb-0000-0000-0000-000000000005", "u5-editor@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-000000000006", "u6-sender@test.local"),
    lossApprover: actorOf("bbbbbbbb-0000-0000-0000-000000000007", "u7-loss@test.local"),
};
const SYSTEM_ADMIN = { ...actorOf("bbbbbbbb-0000-0000-0000-000000000008", "sys@test.local"), is_system: true };

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); transit = await ensureSystemWarehouse(); });
afterEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); });

const key = () => crypto.randomUUID();
const act = (over: { expected_version?: number; reason?: string } = {}) => ({ idempotency_key: key(), ...over });
const versionOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).version;
const statusOf = async (slug: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { slug } })).status;
const period = () => serverPeriod().period;

async function rmStock(rmId: string, locationId: string, condition: "GOOD" | "REJECT" = "GOOD"): Promise<number> {
    const row = await prisma.rMStock.findFirst({ where: { rm_id: rmId, location_id: locationId, stock_condition: condition, period_month: period() } });
    return row ? Number(row.qty) : 0;
}
async function fgStock(fgId: string, locationId: string, condition: "GOOD" | "REJECT" = "GOOD"): Promise<number> {
    const row = await prisma.fGStock.findFirst({ where: { fg_id: fgId, location_id: locationId, stock_condition: condition, period_month: period() } });
    return row ? row.qty : 0;
}

type Opts = { requested?: number; condition?: "GOOD" | "REJECT"; stock?: number; items?: Array<{ rm: "rm" | "rm2"; qty: number; condition?: "GOOD" | "REJECT" }> };

async function packing(opts: Opts = {}): Promise<ResponseStockTransferDTO> {
    const items = opts.items ?? [{ rm: "rm" as const, qty: opts.requested ?? 40, condition: opts.condition }];
    if (opts.stock !== undefined) await seedRmStock(fx.rm.id, fx.source.id, opts.stock, opts.condition ?? "GOOD");
    const draft = await legacyDraft(items.map((item) => ({ item: item.rm, qty: item.qty, condition: item.condition })));
    return transfers.submit(draft.slug, act({ expected_version: draft.version }), U.maker);
}

// The API creates ITEM documents only (BR49), so these suites of the old ledger write LEGACY documents through the fixture (A30).
async function legacyDraft(lines: Array<{ item: "rm" | "rm2" | "fg"; qty: number; condition?: "GOOD" | "REJECT" }>, entity: "RM" | "FG" = "RM"): Promise<ResponseStockTransferDTO> {
    const route = entity === "FG" ? fx.fgWarehouses : { source: fx.source, destination: fx.destination };
    const created = await newLegacyTransfer({
        entity_type: entity, source: route.source, destination: route.destination, actor: U.maker,
        lines: lines.map((line) => ({ item_id: fx[line.item].id, stock_condition: line.condition, qty: line.qty })),
    });
    return transfers.detail(created.slug, U.maker);
}
const lineIds = (detail: ResponseStockTransferDTO) => (detail.items ?? []).map((item) => item.id);

async function prepared(opts: Opts & { qty?: number } = {}): Promise<ResponseStockTransferDTO> {
    const t = await packing({ stock: 100, ...opts });
    return transfers.prepare(t.slug, { items: lineIds(t).map((id) => ({ line_id: id, prepared_qty: opts.qty ?? 35 })), expected_version: t.version, idempotency_key: key() }, U.preparer);
}
async function readyToSend(opts: Opts & { qty?: number } = {}): Promise<ResponseStockTransferDTO> {
    const t = await prepared(opts);
    const pending = await transfers.requestSend(t.slug, { expected_version: t.version, idempotency_key: key() }, U.preparer);
    return transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
}
async function inTransit(opts: Opts & { qty?: number } = {}): Promise<ResponseStockTransferDTO> {
    const t = await readyToSend(opts);
    return transfers.send(t.slug, act({ expected_version: t.version }), U.sender);
}
const receipt = (slug: string, version: number, lines: Array<[string, number]>, actor = U.receiver) =>
    transfers.saveReceipt(slug, { items: lines.map(([line_id, qty]) => ({ line_id, qty })), expected_version: version, idempotency_key: key() }, actor);
const pendingReceiptOf = async (slug: string) => prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug }, status: "PENDING_APPROVAL" } });
const resolutionOf = async (slug: string, kind?: "RETURN" | "LOSS") => prisma.stockTransferResolution.findFirstOrThrow({ where: { transfer: { slug }, ...(kind && { kind }) } });
const resolve = (slug: string, version: number, line: string, kind: "RETURN" | "LOSS", qty: number, actor = U.receiver) =>
    transfers.recordResolution(slug, { line_id: line, kind, qty, reason: "Barang rusak", expected_version: version, idempotency_key: key() }, actor);

describe("prepare (BR9, AC12)", () => {
    test("saves the prepared quantity per line and moves the packing list to PREPARED", async () => {
        const t = await packing();
        const result = await transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 35 }], expected_version: t.version, idempotency_key: key() }, U.preparer);
        expect(result).toMatchObject({ status: "PREPARED", version: t.version + 1 });
        expect(result.items?.[0]).toMatchObject({ requested_qty: 40, prepared_qty: 35 });
        expect((await prisma.stockTransferEvent.findFirstOrThrow({ where: { transfer: { slug: t.slug }, action: "PREPARE" } })).actor_email).toBe(U.preparer.email);
    });

    test("AC12: a quantity above the packing list, a negative one, a foreign line, or a fraction on FG is refused", async () => {
        const t = await packing();
        const line = lineIds(t)[0]!;
        await expect(transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 41 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(transfers.prepare(t.slug, { items: [{ line_id: crypto.randomUUID(), prepared_qty: 1 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: -1 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 1 }, { line_id: line, prepared_qty: 2 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 400 });
        expect(await statusOf(t.slug)).toBe("PACKING_LIST");
        expect((await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } })).prepared_qty.toNumber()).toBe(0);
    });

    test("an FG line takes whole numbers only", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
        const draft = await legacyDraft([{ item: "fg", qty: 10 }], "FG");
        const t = await transfers.submit(draft.slug, act(), U.maker);
        await expect(transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 2.5 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
    });

    test("AB8: prepare before the packing list, or after the send approval, is refused", async () => {
        const draft = await legacyDraft([{ item: "rm", qty: 5 }]);
        await expect(transfers.prepare(draft.slug, { items: [{ line_id: lineIds(draft)[0]!, prepared_qty: 1 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        const ready = await readyToSend();
        await expect(transfers.prepare(ready.slug, { items: [{ line_id: lineIds(ready)[0]!, prepared_qty: 1 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("prepare needs items", async () => {
        const t = await packing();
        await expect(transfers.prepare(t.slug, { idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 422 });
    });
});

describe("request-send and the send approval (BR6–BR8, AC8–AC11, AC14, AC38)", () => {
    test("with the switch on, request-send waits for approval and stores the switch (AC8)", async () => {
        const t = await prepared();
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        expect(pending).toMatchObject({ status: "PENDING_SEND_APPROVAL", send_approval_required: true });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);

        const approved = await transfers.approveSend(pending.slug, act({ expected_version: pending.version }), U.approver);
        expect(approved.status).toBe("READY_TO_SEND");
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);
    });

    test("AC10: with the switch off, request-send is ready to send at once, and the switch is taken once", async () => {
        await changePolicy({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Uji", expected_revision: 1, idempotency_key: key() }, SYSTEM_ADMIN);
        const t = await prepared();
        const ready = await transfers.requestSend(t.slug, act(), U.preparer);
        expect(ready).toMatchObject({ status: "READY_TO_SEND", send_approval_required: false });
    });

    test("AC10 (Simpan dan Ajukan): request-send with items saves and submits in one transaction", async () => {
        const t = await packing({ stock: 100 });
        const result = await transfers.requestSend(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 30 }], expected_version: t.version, idempotency_key: key() }, U.preparer);
        expect(result).toMatchObject({ status: "PENDING_SEND_APPROVAL" });
        expect(result.items?.[0]?.prepared_qty).toBe(30);
        const actions = (await prisma.stockTransferEvent.findMany({ where: { transfer: { slug: t.slug } }, orderBy: { created_at: "asc" } })).map((event) => event.action);
        expect(actions).toEqual(["CREATE", "SUBMIT", "REQUEST_SEND"]);
    });

    test("AC14: all prepared quantities 0 is refused and nothing changes", async () => {
        const t = await packing({ stock: 100 });
        const before = await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug } } });
        await expect(transfers.requestSend(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 0 }], expected_version: t.version, idempotency_key: key() }, U.preparer))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        const prep = await prepared({ stock: undefined });
        const zero = await transfers.prepare(prep.slug, { items: [{ line_id: lineIds(prep)[0]!, prepared_qty: 0 }], expected_version: prep.version, idempotency_key: key() }, U.preparer);
        await expect(transfers.requestSend(zero.slug, act({ expected_version: zero.version }), U.preparer)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });

        expect(await statusOf(t.slug)).toBe("PACKING_LIST");
        expect(await versionOf(t.slug)).toBe(t.version);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug } } })).toBe(before);
        expect((await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } })).prepared_qty.toNumber()).toBe(0);
        expect((await prisma.stockTransfer.findUniqueOrThrow({ where: { slug: zero.slug } })).status).toBe("PREPARED");
    });

    test("AC9: the preparer cannot approve or reject, even with the approve key or a system position", async () => {
        const t = await prepared();
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        for (const actor of [U.preparer, { ...U.preparer, is_system: true }]) {
            await expect(transfers.approveSend(pending.slug, act(), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID", message: "Penyiap barang tidak dapat menyetujui persiapannya sendiri" });
            await expect(transfers.rejectSend(pending.slug, act({ reason: "Salah" }), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        }
        expect(await statusOf(pending.slug)).toBe("PENDING_SEND_APPROVAL");
    });

    test("AC38: an editor who prepared also cannot decide, but the maker of the draft can", async () => {
        const t = await packing({ stock: 100 });
        const line = lineIds(t)[0]!;
        const first = await transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 35 }], idempotency_key: key() }, U.preparer);
        const second = await transfers.prepare(t.slug, { items: [{ line_id: line, prepared_qty: 40 }], expected_version: first.version, idempotency_key: key() }, U.editor);
        const pending = await transfers.requestSend(t.slug, act({ expected_version: second.version }), U.preparer);

        await expect(transfers.approveSend(t.slug, act(), U.editor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        const approved = await transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.maker);
        expect(approved.status).toBe("READY_TO_SEND");
    });

    test("AC11: a reject returns to PREPARED with the reason; the staff changes the quantity and submits again", async () => {
        const t = await prepared();
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        await expect(transfers.rejectSend(pending.slug, act(), U.approver)).rejects.toMatchObject({ statusCode: 422 });

        const rejected = await transfers.rejectSend(pending.slug, act({ reason: " Qty terlalu besar " }), U.approver);
        expect(rejected.status).toBe("PREPARED");
        expect(rejected.timeline?.at(-1)).toMatchObject({ action: "REJECT_SEND", reason: "Qty terlalu besar", status_after: "PREPARED" });
        expect(rejected.items?.[0]).toMatchObject({ requested_qty: 40, prepared_qty: 35 });

        const again = await transfers.requestSend(rejected.slug, { items: [{ line_id: lineIds(rejected)[0]!, prepared_qty: 30 }], expected_version: rejected.version, idempotency_key: key() }, U.preparer);
        expect(again).toMatchObject({ status: "PENDING_SEND_APPROVAL" });
        expect(again.items?.[0]).toMatchObject({ requested_qty: 40, prepared_qty: 30 });
    });

    test("AC27: a waiting document keeps its approval after the switch goes off; a later request-send needs none", async () => {
        const waiting = await prepared();
        const pending = await transfers.requestSend(waiting.slug, act({ expected_version: waiting.version }), U.preparer);
        await changePolicy({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Matikan", expected_revision: 1, idempotency_key: key() }, SYSTEM_ADMIN);
        expect(await statusOf(pending.slug)).toBe("PENDING_SEND_APPROVAL");
        await expect(transfers.send(pending.slug, act(), U.sender)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });

        const later = await prepared({ stock: undefined });
        expect((await transfers.requestSend(later.slug, act(), U.preparer)).status).toBe("READY_TO_SEND");
    });

    test("AB9: turning the switch off does not skip a waiting approval, and the history keeps the change", async () => {
        const t = await prepared();
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        const policy = await changePolicy({ send_approval_enabled: false, receive_approval_enabled: true, reason: "Lewati", expected_revision: 1, idempotency_key: key() }, U.preparer);
        expect(policy.history[0]).toMatchObject({ actor: { email: U.preparer.email }, reason: "Lewati" });
        await expect(transfers.send(pending.slug, act(), U.preparer)).rejects.toMatchObject({ statusCode: 409 });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);
    });

    test("AB8: approve, reject, or send before request-send is refused", async () => {
        const t = await prepared();
        await expect(transfers.approveSend(t.slug, act(), U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transfers.rejectSend(t.slug, act({ reason: "x" }), U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transfers.send(t.slug, act(), U.sender)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);
    });
});

describe("send (BR10, BR11, AC4, AC13, AC15, AB1, AB2)", () => {
    test("AC13: send posts source −35 and Dalam Perjalanan +35 in one posting group", async () => {
        const t = await readyToSend();
        const sent = await transfers.send(t.slug, act({ expected_version: t.version }), U.sender);

        expect(sent).toMatchObject({ status: "IN_TRANSIT", sent_by: { email: U.sender.email } });
        expect(sent.send_posting_group_id).not.toBeNull();
        expect(sent.items?.[0]).toMatchObject({ sent_qty: 35, prepared_qty: 35, free_qty: 35 });
        expect(sent.summary).toMatchObject({ total_sent: 35, total_open: 35 });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(65);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(35);
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(0);
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: sent.send_posting_group_id! } });
        expect(movements).toHaveLength(2);
        expect(movements.map((movement) => movement.type).sort()).toEqual(["IN", "OUT"]);
    });

    test("a line with prepared quantity 0 is not sent; the others are", async () => {
        const t = await packing({ items: [{ rm: "rm", qty: 10 }, { rm: "rm2", qty: 10 }] });
        await seedRmStock(fx.rm.id, fx.source.id, 50);
        await seedRmStock(fx.rm2.id, fx.source.id, 50);
        const lineOfItem = (slug: string) => t.items!.find((item) => item.item.slug === slug)!.id;
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: lineOfItem(fx.rm.slug), prepared_qty: 10 }, { line_id: lineOfItem(fx.rm2.slug), prepared_qty: 0 }], idempotency_key: key() }, U.preparer);
        const pending = await transfers.requestSend(t.slug, act({ expected_version: prep.version }), U.preparer);
        const ready = await transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.approver);
        const sent = await transfers.send(t.slug, act({ expected_version: ready.version }), U.sender);

        expect(sent.items?.map((item) => item.sent_qty).sort()).toEqual([0, 10]);
        expect(await rmStock(fx.rm2.id, fx.source.id)).toBe(50);
        expect(await rmStock(fx.rm2.id, transit.id)).toBe(0);
    });

    test("AC15: send is refused when the source fell below the prepared quantity", async () => {
        const t = await readyToSend();
        await prisma.rMStock.updateMany({ where: { rm_id: fx.rm.id, location_id: fx.source.id }, data: { qty: 30 } });
        await expect(transfers.send(t.slug, act({ expected_version: t.version }), U.sender)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(30);
        expect(await statusOf(t.slug)).toBe("READY_TO_SEND");
        expect(await rmStock(fx.rm.id, transit.id)).toBe(0);
    });

    test("send is refused when a Warehouse became unusable after the packing list", async () => {
        const t = await readyToSend();
        await prisma.warehouse.update({ where: { id: fx.destination.id }, data: { deleted_at: new Date() } });
        await expect(transfers.send(t.slug, act({ expected_version: t.version }), U.sender)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);
    });

    test("AB1: a double send posts once; a second send with another key is a 409", async () => {
        const t = await readyToSend();
        const input = act({ expected_version: t.version });
        const results = await Promise.all(Array.from({ length: 6 }, () => transfers.send(t.slug, input, U.sender)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(65);
        await expect(transfers.send(t.slug, act(), U.sender)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        const parallel = await Promise.allSettled([transfers.send(t.slug, act(), U.sender), transfers.send(t.slug, act(), U.sender)]);
        expect(parallel.every((result) => result.status === "rejected")).toBe(true);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(65);
    });

    test("AB2: two transfers of 60 from a stock of 100, sent in parallel: one wins, the other is STOCK_INSUFFICIENT", async () => {
        const first = await readyToSend({ requested: 60, qty: 60 });
        const second = await readyToSend({ requested: 60, qty: 60, stock: undefined });
        const results = await Promise.allSettled([
            transfers.send(first.slug, act({ expected_version: first.version }), U.sender),
            transfers.send(second.slug, act({ expected_version: second.version }), U.sender),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const failed = results.find((result) => result.status === "rejected");
        expect(failed && "reason" in failed && failed.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(40);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(60);
    });

    test("a held transfer row lock makes a parallel cancel and send settle in one order", async () => {
        const t = await readyToSend();
        const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM stock_transfers WHERE slug = ${t.slug} FOR UPDATE`; });
        const settle = <T,>(call: Promise<T>) => call.then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
        const sendCall = settle(transfers.send(t.slug, act(), U.sender));
        const cancelCall = settle(transfers.cancel(t.slug, act({ reason: "Batal" }), U.maker));
        await waitForLockWaiters(2);
        await holder.release();
        const [sent, cancelled] = await Promise.all([sendCall, cancelCall]);
        expect([sent.ok, cancelled.ok].filter(Boolean)).toHaveLength(1);
        const status = await statusOf(t.slug);
        expect(status === "IN_TRANSIT" || status === "CANCELLED").toBe(true);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(status === "IN_TRANSIT" ? 65 : 100);
    });
});

describe("receipt check and approval (BR12–BR14, AC16–AC20, AB3)", () => {
    test("AC16: a check of 30 from 35 is saved with difference 5; 36 is refused", async () => {
        const t = await inTransit();
        const [line] = lineIds(t);
        await expect(receipt(t.slug, t.version, [[line!, 36]])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(receipt(t.slug, t.version, [[line!, 0]])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        const saved = await receipt(t.slug, t.version, [[line!, 30]]);
        expect(saved.receipts).toHaveLength(1);
        expect(saved.receipts?.[0]).toMatchObject({ sequence: 1, status: "PENDING_APPROVAL", approval_required: true, checked_by: { email: U.receiver.email } });
        expect(saved.items?.[0]).toMatchObject({ pending_qty: 30, received_qty: 0, free_qty: 5 });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(0);
    });

    test("AC17: another user with the approve key approves; destination 30, in transit 5", async () => {
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const pending = await pendingReceiptOf(t.slug);
        const done = await transfers.approveReceipt(t.slug, pending.id, act({ expected_version: saved.version }), U.approver);

        expect(done.receipts?.[0]).toMatchObject({ status: "ACCEPTED", decided_by: { email: U.approver.email } });
        expect(done.receipts?.[0]?.posting_group_id).not.toBeNull();
        expect(done.items?.[0]).toMatchObject({ received_qty: 30, pending_qty: 0, free_qty: 5 });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);
        expect(done.status).toBe("IN_TRANSIT");
    });

    test("AC18: the checker cannot approve or reject the own check, even as a system position", async () => {
        const t = await inTransit();
        await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const pending = await pendingReceiptOf(t.slug);
        for (const actor of [U.receiver, { ...U.receiver, is_system: true }]) {
            await expect(transfers.approveReceipt(t.slug, pending.id, act(), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
            await expect(transfers.rejectReceipt(t.slug, pending.id, act({ reason: "x" }), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        }
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(0);
    });

    test("AC19: with the receive switch off, the saved check posts at once", async () => {
        await changePolicy({ send_approval_enabled: true, receive_approval_enabled: false, reason: "Uji", expected_revision: 1, idempotency_key: key() }, SYSTEM_ADMIN);
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        expect(saved.receipts?.[0]).toMatchObject({ status: "ACCEPTED", approval_required: false });
        expect(saved.items?.[0]).toMatchObject({ received_qty: 30, pending_qty: 0 });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);
    });

    test("a reject frees the quantity, needs a reason, and a new check can follow (A5)", async () => {
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const pending = await pendingReceiptOf(t.slug);
        await expect(transfers.rejectReceipt(t.slug, pending.id, act(), U.approver)).rejects.toMatchObject({ statusCode: 422 });
        const rejected = await transfers.rejectReceipt(t.slug, pending.id, act({ reason: " Salah hitung ", expected_version: saved.version }), U.approver);
        expect(rejected.receipts?.[0]).toMatchObject({ status: "REJECTED", reject_reason: "Salah hitung" });
        expect(rejected.items?.[0]).toMatchObject({ pending_qty: 0, received_qty: 0, free_qty: 35 });
        const again = await receipt(t.slug, rejected.version, [[lineIds(t)[0]!, 35]]);
        expect(again.receipts?.map((row) => row.sequence)).toEqual([1, 2]);
    });

    test("A14: a second check is refused while one waits for approval", async () => {
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 10]]);
        await expect(receipt(t.slug, saved.version, [[lineIds(t)[0]!, 5]])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_PENDING_EXISTS" });
    });

    test("AC20: a later receipt of 2 is accepted; destination 32 and the open difference 3", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const first = await receipt(t.slug, t.version, [[line, 30]]);
        const done = await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: first.version }), U.approver);
        const second = await receipt(t.slug, done.version, [[line, 2]]);
        const accepted = await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: second.version }), U.approver);
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(32);
        expect(accepted.summary.total_open).toBe(3);
        expect(accepted.items?.[0]).toMatchObject({ received_qty: 32, free_qty: 3 });
    });

    test("approve or reject of a receipt that is not waiting, or of another transfer, is refused", async () => {
        const t = await inTransit();
        const other = await inTransit({ stock: undefined });
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const pending = await pendingReceiptOf(t.slug);
        await expect(transfers.approveReceipt(other.slug, pending.id, act(), U.approver)).rejects.toMatchObject({ statusCode: 404 });
        await transfers.approveReceipt(t.slug, pending.id, act({ expected_version: saved.version }), U.approver);
        await expect(transfers.approveReceipt(t.slug, pending.id, act(), U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transfers.rejectReceipt(t.slug, pending.id, act({ reason: "x" }), U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("approve is refused when the destination became unusable; a stale version is a 409", async () => {
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const pending = await pendingReceiptOf(t.slug);
        await expect(transfers.approveReceipt(t.slug, pending.id, act({ expected_version: saved.version - 1 }), U.approver)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await prisma.warehouse.update({ where: { id: fx.destination.id }, data: { deleted_at: new Date() } });
        await expect(transfers.approveReceipt(t.slug, pending.id, act({ expected_version: saved.version }), U.approver)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(0);
    });

    test("AB8: receive before send is refused", async () => {
        const t = await readyToSend();
        await expect(receipt(t.slug, t.version, [[lineIds(t)[0]!, 1]])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("AB3: two receipts in parallel for one line never receive more than was sent", async () => {
        await changePolicy({ send_approval_enabled: true, receive_approval_enabled: false, reason: "Uji", expected_revision: 1, idempotency_key: key() }, SYSTEM_ADMIN);
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const results = await Promise.allSettled(Array.from({ length: 6 }, () => receipt(t.slug, t.version, [[line, 20]])));
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const row = await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } });
        expect(row.received_qty.toNumber()).toBe(20);
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(20);

        // A second race inside the free difference of 15: one call of 10 wins, the other is stale; a third of 10 is over the rest.
        const current = await versionOf(t.slug);
        const second = await Promise.allSettled([receipt(t.slug, current, [[line, 10]]), receipt(t.slug, current, [[line, 10]])]);
        expect(second.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loser = second.find((result) => result.status === "rejected");
        expect(loser && "reason" in loser && loser.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect((await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } })).received_qty.toNumber()).toBe(30);
        await expect(receipt(t.slug, await versionOf(t.slug), [[line, 10]])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
    });

    test("AC4: REJECT stock moves as REJECT and GOOD stays unchanged", async () => {
        await seedRmStock(fx.rm.id, fx.source.id, 5, "REJECT");
        const t = await inTransit({ condition: "REJECT", requested: 5, qty: 5, stock: undefined });
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 5]]);
        const done = await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: saved.version }), U.approver);
        expect(done.status).toBe("COMPLETED");
        expect(await rmStock(fx.rm.id, fx.source.id, "REJECT")).toBe(0);
        expect(await rmStock(fx.rm.id, fx.destination.id, "REJECT")).toBe(5);
        expect(await rmStock(fx.rm.id, fx.destination.id, "GOOD")).toBe(0);
    });

    test("an FG transfer posts whole numbers through the FG ledger", async () => {
        await seedFgStock(fx.fg.id, fx.fgWarehouses.source.id, 50);
        const draft = await legacyDraft([{ item: "fg", qty: 10 }], "FG");
        const t = await transfers.submit(draft.slug, act(), U.maker);
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 8 }], idempotency_key: key() }, U.preparer);
        const pending = await transfers.requestSend(t.slug, act({ expected_version: prep.version }), U.preparer);
        const ready = await transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.approver);
        const sent = await transfers.send(t.slug, act({ expected_version: ready.version }), U.sender);
        expect(await fgStock(fx.fg.id, fx.fgWarehouses.source.id)).toBe(42);
        expect(await fgStock(fx.fg.id, transit.id)).toBe(8);
        const saved = await receipt(t.slug, sent.version, [[lineIds(t)[0]!, 8]]);
        await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: saved.version }), U.approver);
        expect(await fgStock(fx.fg.id, fx.fgWarehouses.destination.id)).toBe(8);
        expect(await fgStock(fx.fg.id, transit.id)).toBe(0);
    });
});

describe("returns, losses, and completion (BR15–BR18, AC21–AC24, AC36, AB5, AB6)", () => {
    async function received30(): Promise<{ t: ResponseStockTransferDTO; line: string; version: number }> {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const saved = await receipt(t.slug, t.version, [[line, 30]]);
        const done = await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: saved.version }), U.approver);
        return { t, line, version: done.version };
    }

    test("AC21: a return waits for the source to confirm; then the source rises and in transit falls", async () => {
        const { t, line, version } = await received30();
        const recorded = await resolve(t.slug, version, line, "RETURN", 2);
        expect(recorded.resolutions?.[0]).toMatchObject({ kind: "RETURN", status: "PENDING", qty: 2, reason: "Barang rusak" });
        expect(recorded.items?.[0]).toMatchObject({ pending_qty: 2, free_qty: 3 });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(65);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);

        const confirmed = await transfers.confirmReturn(t.slug, (await resolutionOf(t.slug)).id, act({ expected_version: recorded.version }), U.sender);
        expect(confirmed.resolutions?.[0]).toMatchObject({ status: "DONE", decided_by: { email: U.sender.email } });
        expect(confirmed.items?.[0]).toMatchObject({ returned_qty: 2, pending_qty: 0 });
        expect(confirmed.summary.total_open).toBe(3);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(67);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(3);
    });

    test("AB8: a return confirm before the return is recorded, or twice, is refused", async () => {
        const { t, line, version } = await received30();
        await expect(transfers.confirmReturn(t.slug, crypto.randomUUID(), act(), U.sender)).rejects.toMatchObject({ statusCode: 404 });
        const recorded = await resolve(t.slug, version, line, "RETURN", 2);
        const id = (await resolutionOf(t.slug)).id;
        await transfers.confirmReturn(t.slug, id, act({ expected_version: recorded.version }), U.sender);
        await expect(transfers.confirmReturn(t.slug, id, act(), U.sender)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        const loss = await resolve(t.slug, await versionOf(t.slug), line, "LOSS", 1);
        await expect(transfers.confirmReturn(t.slug, (await resolutionOf(t.slug, "LOSS")).id, act(), U.sender)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(loss.version).toBeGreaterThan(version);
    });

    test("AC22 and AC24: an approved loss closes the difference, completes the transfer, and sent = received + returned + lost", async () => {
        const { t, line, version } = await received30();
        const ret = await resolve(t.slug, version, line, "RETURN", 2);
        const confirmed = await transfers.confirmReturn(t.slug, (await resolutionOf(t.slug, "RETURN")).id, act({ expected_version: ret.version }), U.sender);
        const lossRecorded = await resolve(t.slug, confirmed.version, line, "LOSS", 3);
        expect(lossRecorded.status).toBe("IN_TRANSIT");

        const done = await transfers.approveLoss(t.slug, (await resolutionOf(t.slug, "LOSS")).id, act({ expected_version: lossRecorded.version }), U.lossApprover);
        expect(done.status).toBe("COMPLETED");
        expect(done.items?.[0]).toMatchObject({ sent_qty: 35, received_qty: 30, returned_qty: 2, lost_qty: 3, pending_qty: 0, free_qty: 0 });
        expect(done.summary.total_open).toBe(0);
        expect(done.timeline?.at(-1)).toMatchObject({ action: "LOSS_APPROVE", status_before: "IN_TRANSIT", status_after: "COMPLETED" });
        expect(await rmStock(fx.rm.id, transit.id)).toBe(0);
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(67);
        const movement = await prisma.stockMovement.findFirstOrThrow({ where: { posting_group_id: done.resolutions?.find((row) => row.kind === "LOSS")?.posting_group_id ?? "" } });
        expect(movement).toMatchObject({ type: "OUT", location_id: transit.id });
        expect(await prisma.stockMovement.count({ where: { posting_group_id: movement.posting_group_id! } })).toBe(1);

        await expect(receipt(t.slug, done.version, [[line, 1]])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(transfers.cancel(t.slug, act({ reason: "x" }), U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        await expect(resolve(t.slug, done.version, line, "RETURN", 1)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("AC23: the recorder and a receipt checker cannot decide a loss; a blank reason is refused", async () => {
        const { t, line, version } = await received30();
        await expect(transfers.recordResolution(t.slug, { line_id: line, kind: "LOSS", qty: 1, reason: "   ", expected_version: version, idempotency_key: key() }, U.lossApprover))
            .rejects.toMatchObject({ statusCode: 422 });
        const recorded = await resolve(t.slug, version, line, "LOSS", 1, U.editor);
        const id = (await resolutionOf(t.slug)).id;
        for (const actor of [U.editor, U.receiver, { ...U.receiver, is_system: true }]) {
            await expect(transfers.approveLoss(t.slug, id, act(), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
            await expect(transfers.rejectLoss(t.slug, id, act({ reason: "x" }), actor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        }
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);
        expect(recorded.items?.[0]?.pending_qty).toBe(1);
    });

    test("AB6: a loss without an approval stays pending; a reject needs a reason and frees the quantity", async () => {
        const { t, line, version } = await received30();
        const recorded = await resolve(t.slug, version, line, "LOSS", 5);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);
        const id = (await resolutionOf(t.slug)).id;
        await expect(transfers.rejectLoss(t.slug, id, act(), U.lossApprover)).rejects.toMatchObject({ statusCode: 422 });
        const rejected = await transfers.rejectLoss(t.slug, id, act({ reason: "Bukti kurang", expected_version: recorded.version }), U.lossApprover);
        expect(rejected.resolutions?.[0]).toMatchObject({ status: "REJECTED", reject_reason: "Bukti kurang" });
        expect(rejected.items?.[0]).toMatchObject({ pending_qty: 0, lost_qty: 0, free_qty: 5 });
        expect(rejected.status).toBe("IN_TRANSIT");
        await expect(transfers.approveLoss(t.slug, id, act(), U.lossApprover)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("AC36: a loss above the free difference is refused; cancelling the waiting return frees it", async () => {
        const { t, line, version } = await received30();
        const ret = await resolve(t.slug, version, line, "RETURN", 2);
        await expect(resolve(t.slug, ret.version, line, "LOSS", 4)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(resolve(t.slug, ret.version, line, "LOSS", 3)).resolves.toBeDefined();
        const before = { source: await rmStock(fx.rm.id, fx.source.id), transit: await rmStock(fx.rm.id, transit.id) };
        const cancelled = await transfers.cancelResolution(t.slug, (await resolutionOf(t.slug, "RETURN")).id, act({ expected_version: await versionOf(t.slug) }), U.receiver);
        expect(cancelled.resolutions?.find((row) => row.kind === "RETURN")?.status).toBe("CANCELLED");
        expect(cancelled.items?.[0]).toMatchObject({ pending_qty: 3, free_qty: 2 });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(before.source);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(before.transit);
        await expect(transfers.cancelResolution(t.slug, (await resolutionOf(t.slug, "RETURN")).id, act(), U.receiver)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
    });

    test("a return or loss of 0, or on a line of another transfer, is refused", async () => {
        const { t, line, version } = await received30();
        await expect(resolve(t.slug, version, line, "RETURN", 0)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(resolve(t.slug, version, crypto.randomUUID(), "RETURN", 1)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
    });

    test("a confirmed return is refused when the source became unusable", async () => {
        const { t, line, version } = await received30();
        const recorded = await resolve(t.slug, version, line, "RETURN", 2);
        await prisma.warehouse.update({ where: { id: fx.source.id }, data: { deleted_at: new Date() } });
        await expect(transfers.confirmReturn(t.slug, (await resolutionOf(t.slug)).id, act({ expected_version: recorded.version }), U.sender)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        expect(await rmStock(fx.rm.id, transit.id)).toBe(5);
    });

    test("AB3: parallel outcomes for the same free difference never exceed it", async () => {
        const { t, line, version } = await received30();
        const results = await Promise.allSettled(Array.from({ length: 6 }, () => resolve(t.slug, version, line, "LOSS", 5)));
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await prisma.stockTransferResolution.count({ where: { transfer: { slug: t.slug } } })).toBe(1);
        const row = await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } });
        expect(row.pending_qty.toNumber()).toBe(5);
    });
});

describe("idempotency matrix on every posting write (BR23, T08)", () => {
    type Case = { name: string; setup: () => Promise<() => (actor: typeof U.maker, key: string, tweak?: boolean) => Promise<ResponseStockTransferDTO>>; effect: () => Promise<number> };

    const cases: Case[] = [
        {
            name: "prepare",
            setup: async () => { const t = await packing({ stock: 100 }); return () => (actor, k, tweak) => transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: tweak ? 20 : 35 }], idempotency_key: k }, actor); },
            effect: async () => prisma.stockTransferEvent.count({ where: { action: "PREPARE", transfer: { slug: { startsWith: "trf-" } } } }),
        },
        {
            name: "request-send with items",
            setup: async () => { const t = await packing({ stock: 100 }); return () => (actor, k, tweak) => transfers.requestSend(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: tweak ? 20 : 35 }], idempotency_key: k }, actor); },
            effect: async () => prisma.stockTransferEvent.count({ where: { action: "REQUEST_SEND" } }),
        },
        {
            name: "request-send without items",
            setup: async () => { const t = await prepared(); return () => (actor, k, tweak) => transfers.requestSend(t.slug, { expected_version: tweak ? t.version + 5 : undefined, idempotency_key: k }, actor); },
            effect: async () => prisma.stockTransferEvent.count({ where: { action: "REQUEST_SEND" } }),
        },
        {
            name: "send approval",
            setup: async () => { const t = await prepared(); const p = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer); return () => (actor, k, tweak) => transfers.approveSend(p.slug, { expected_version: tweak ? 99 : undefined, idempotency_key: k }, actor); },
            effect: async () => prisma.stockTransferEvent.count({ where: { action: "APPROVE_SEND" } }),
        },
        {
            name: "send approval reject",
            setup: async () => { const t = await prepared(); const p = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer); return () => (actor, k, tweak) => transfers.rejectSend(p.slug, { reason: tweak ? "Lain" : "Salah", idempotency_key: k }, actor); },
            effect: async () => prisma.stockTransferEvent.count({ where: { action: "REJECT_SEND" } }),
        },
        {
            name: "send",
            setup: async () => { const t = await readyToSend(); return () => (actor, k, tweak) => transfers.send(t.slug, { expected_version: tweak ? 99 : undefined, idempotency_key: k }, actor); },
            effect: async () => rmStock(fx.rm.id, fx.source.id),
        },
    ];

    for (const c of cases) {
        test(`${c.name}: replay is replayed true with one effect; another payload is IDEMPOTENCY_CONFLICT; parallel identical calls run once`, async () => {
            const call = (await c.setup())();
            const actor = c.name.includes("approv") || c.name.includes("reject") ? U.approver : c.name === "send" ? U.sender : U.preparer;
            const k = key();
            const first = await call(actor, k);
            const effect = await c.effect();
            const second = await call(actor, k);
            expect(first.replayed).toBeUndefined();
            expect(second.replayed).toBe(true);
            expect(await c.effect()).toBe(effect);
            await expect(call(actor, k, true)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
            expect(await c.effect()).toBe(effect);
        });
    }

    test("parallel identical request-send, approve, and send calls run once each", async () => {
        const t = await prepared();
        const requestKey = key();
        const results = await Promise.all(Array.from({ length: 5 }, () => transfers.requestSend(t.slug, { expected_version: t.version, idempotency_key: requestKey }, U.preparer)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        const pending = results.find((result) => !result.replayed)!;
        const approveKey = key();
        const approvals = await Promise.all(Array.from({ length: 5 }, () => transfers.approveSend(t.slug, { expected_version: pending.version, idempotency_key: approveKey }, U.approver)));
        expect(approvals.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: { in: ["REQUEST_SEND", "APPROVE_SEND"] } } })).toBe(2);
    });

    test("the key is scoped per actor on a posting write", async () => {
        const t = await readyToSend();
        const shared = key();
        await transfers.send(t.slug, { idempotency_key: shared }, U.sender);
        await expect(transfers.send(t.slug, { idempotency_key: shared }, U.maker)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(65);
    });

    test("receipt, receipt decision, and outcome writes replay once and conflict on another payload", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const receiptInput = { items: [{ line_id: line, qty: 30 }], expected_version: t.version, idempotency_key: key() };
        const saved = await transfers.saveReceipt(t.slug, receiptInput, U.receiver);
        const replay = await transfers.saveReceipt(t.slug, receiptInput, U.receiver);
        expect(replay.replayed).toBe(true);
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t.slug } } })).toBe(1);
        await expect(transfers.saveReceipt(t.slug, { ...receiptInput, items: [{ line_id: line, qty: 31 }] }, U.receiver)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

        const receiptId = (await pendingReceiptOf(t.slug)).id;
        const approveInput = { expected_version: saved.version, idempotency_key: key() };
        const results = await Promise.all(Array.from({ length: 5 }, () => transfers.approveReceipt(t.slug, receiptId, approveInput, U.approver)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);

        const resolutionInput = { line_id: line, kind: "LOSS" as const, qty: 2, reason: "Rusak", expected_version: await versionOf(t.slug), idempotency_key: key() };
        await transfers.recordResolution(t.slug, resolutionInput, U.receiver);
        expect((await transfers.recordResolution(t.slug, resolutionInput, U.receiver)).replayed).toBe(true);
        await expect(transfers.recordResolution(t.slug, { ...resolutionInput, qty: 3 }, U.receiver)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.stockTransferResolution.count({ where: { transfer: { slug: t.slug } } })).toBe(1);

        const lossId = (await resolutionOf(t.slug)).id;
        const lossInput = { expected_version: await versionOf(t.slug), idempotency_key: key() };
        const approvedLoss = await Promise.all(Array.from({ length: 4 }, () => transfers.approveLoss(t.slug, lossId, lossInput, U.lossApprover)));
        expect(approvedLoss.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(3);
        const returnRecorded = await resolve(t.slug, await versionOf(t.slug), line, "RETURN", 1);
        const confirmInput = { expected_version: returnRecorded.version, idempotency_key: key() };
        const returnId = (await resolutionOf(t.slug, "RETURN")).id;
        const confirms = await Promise.all(Array.from({ length: 4 }, () => transfers.confirmReturn(t.slug, returnId, confirmInput, U.sender)));
        expect(confirms.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(66);
    });
});

describe("policy lock against request-send and a saved receipt check (BR21, N4, L036, L042)", () => {
    test("a request-send that waits for a policy change in flight reads the committed switch", async () => {
        const t = await prepared();
        const holder = await holdLock(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(7302101::bigint)`;
            await tx.stockTransferApprovalPolicy.update({ where: { id: 1 }, data: { send_approval_enabled: false, revision: { increment: 1 } } });
        });
        const pending = transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await pending;
        expect(outcome.ok && outcome.value).toMatchObject({ status: "READY_TO_SEND", send_approval_required: false });
    });

    test("a receipt check that waits for a policy change in flight reads the committed switch", async () => {
        const t = await inTransit();
        const holder = await holdLock(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(7302101::bigint)`;
            await tx.stockTransferApprovalPolicy.update({ where: { id: 1 }, data: { receive_approval_enabled: false, revision: { increment: 1 } } });
        });
        const pending = receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
        await waitForLockWaiters(1);
        await holder.release();
        const outcome = await pending;
        expect(outcome.ok && outcome.value.receipts?.[0]).toMatchObject({ approval_required: false, status: "ACCEPTED" });
        expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
    });

    test("a policy change waits for a saved receipt check in flight and does not alter its stored switch", async () => {
        const t = await inTransit();
        const [saved, changed] = await Promise.all([
            receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]),
            changePolicy({ send_approval_enabled: true, receive_approval_enabled: false, reason: "Matikan", expected_revision: 1, idempotency_key: key() }, SYSTEM_ADMIN),
        ]);
        expect(changed.revision).toBe(2);
        const stored = await prisma.stockTransferReceipt.findFirstOrThrow({ where: { transfer: { slug: t.slug } } });
        expect(stored.approval_required).toBe(saved.receipts?.[0]?.approval_required === true);
        expect(stored.status).toBe(stored.approval_required ? "PENDING_APPROVAL" : "ACCEPTED");
        if (stored.approval_required) expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(0);
        else expect(await rmStock(fx.rm.id, fx.destination.id)).toBe(30);
    });
});

describe("abuse AB7 and server-computed fields (S10)", () => {
    test("a client sent quantity, status, or balance is never stored", async () => {
        const t = await packing({ stock: 100 });
        const tampered = { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 10 }], idempotency_key: key(), sent_qty: 99, status: "IN_TRANSIT" } as never;
        const result = await transfers.prepare(t.slug, tampered, U.preparer);
        expect(result.status).toBe("PREPARED");
        expect(result.items?.[0]).toMatchObject({ prepared_qty: 10, sent_qty: 0 });
        expect(await rmStock(fx.rm.id, transit.id)).toBe(0);
    });

    test("AB6: a sent document is not edited and its sent quantity never changes", async () => {
        const t = await inTransit();
        await expect(transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 1 }], idempotency_key: key() }, U.preparer)).rejects.toMatchObject({ statusCode: 409 });
        // PUT takes the full create request (contract hand-off (a)); a sent document answers 409 whatever the body holds.
        const body = { entity_type: "RM" as const, source_warehouse_slug: fx.source.slug, destination_warehouse_slug: fx.destination.slug, items: [{ item_id: fx.itemRm.id, qty: 1 }] };
        await expect(transfers.edit(t.slug, { ...body, expected_version: t.version, notes: "x", idempotency_key: key() }, U.maker)).rejects.toMatchObject({ statusCode: 409 });
        expect((await prisma.stockTransferItem.findFirstOrThrow({ where: { transfer: { slug: t.slug } } })).sent_qty.toNumber()).toBe(35);
        expect(await prisma.stockMovement.count({ where: { posting_group_id: t.send_posting_group_id! } })).toBe(2);
    });
});

describe("replay of the reject, cancel, and outcome-cancel writes (F4, T08)", () => {
    test("draft cancel: a replay of a cancel on a draft returns replayed true; another reason is IDEMPOTENCY_CONFLICT", async () => {
        const t = await packing();
        const input = { reason: "Salah gudang", idempotency_key: key() };
        const first = await transfers.cancel(t.slug, input, U.maker);
        const replay = await transfers.cancel(t.slug, input, U.maker);
        expect(first.status).toBe("CANCELLED");
        expect(replay).toMatchObject({ replayed: true, status: "CANCELLED" });
        await expect(transfers.cancel(t.slug, { ...input, reason: "Lain" }, U.maker)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "CANCEL" } })).toBe(1);
    });

    test("receipt reject: replay, conflict, and parallel identical calls run once", async () => {
        const t = await inTransit();
        const saved = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]);
        const id = (await pendingReceiptOf(t.slug)).id;
        const input = { reason: "Salah hitung", expected_version: saved.version, idempotency_key: key() };
        const results = await Promise.all(Array.from({ length: 5 }, () => transfers.rejectReceipt(t.slug, id, input, U.approver)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect((await transfers.rejectReceipt(t.slug, id, input, U.approver)).replayed).toBe(true);
        await expect(transfers.rejectReceipt(t.slug, id, { ...input, reason: "Lain" }, U.approver)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "RECEIPT_REJECT" } })).toBe(1);
    });

    test("loss reject: replay, conflict, and parallel identical calls run once", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const recorded = await resolve(t.slug, t.version, line, "LOSS", 3);
        const id = (await resolutionOf(t.slug)).id;
        const input = { reason: "Bukti kurang", expected_version: recorded.version, idempotency_key: key() };
        const results = await Promise.all(Array.from({ length: 5 }, () => transfers.rejectLoss(t.slug, id, input, U.lossApprover)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect((await transfers.rejectLoss(t.slug, id, input, U.lossApprover)).replayed).toBe(true);
        await expect(transfers.rejectLoss(t.slug, id, { ...input, reason: "Lain" }, U.lossApprover)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "LOSS_REJECT" } })).toBe(1);
    });

    test("outcome cancel: replay, conflict, and parallel identical calls run once", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const recorded = await resolve(t.slug, t.version, line, "RETURN", 2);
        const id = (await resolutionOf(t.slug)).id;
        const input = { expected_version: recorded.version, idempotency_key: key() };
        const results = await Promise.all(Array.from({ length: 5 }, () => transfers.cancelResolution(t.slug, id, input, U.receiver)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect((await transfers.cancelResolution(t.slug, id, input, U.receiver)).replayed).toBe(true);
        await expect(transfers.cancelResolution(t.slug, id, { ...input, expected_version: input.expected_version + 9 }, U.receiver)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: t.slug }, action: "RESOLUTION_CANCEL" } })).toBe(1);
    });
});

describe("a replay returns the first result, not the current state (F2, S11)", () => {
    test("prepare: a replay after the request-send still shows PREPARED with the first quantities", async () => {
        const t = await packing({ stock: 100 });
        const input = { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 35 }], idempotency_key: key() };
        const first = await transfers.prepare(t.slug, input, U.preparer);
        await transfers.requestSend(t.slug, act({ expected_version: first.version }), U.preparer);

        const replay = await transfers.prepare(t.slug, input, U.preparer);

        expect(replay).toMatchObject({ replayed: true, status: "PREPARED", version: first.version });
        expect(replay.items?.[0]).toMatchObject({ prepared_qty: 35 });
        expect(await statusOf(t.slug)).toBe("PENDING_SEND_APPROVAL");
    });

    test("send approval and send: a replay after the next step returns the state of its own step", async () => {
        const t = await prepared();
        const pending = await transfers.requestSend(t.slug, act({ expected_version: t.version }), U.preparer);
        const approveInput = { expected_version: pending.version, idempotency_key: key() };
        const approved = await transfers.approveSend(t.slug, approveInput, U.approver);
        const sendInput = { expected_version: approved.version, idempotency_key: key() };
        const sent = await transfers.send(t.slug, sendInput, U.sender);

        expect(await transfers.approveSend(t.slug, approveInput, U.approver)).toMatchObject({ replayed: true, status: "READY_TO_SEND", version: approved.version });
        const sendReplay = await transfers.send(t.slug, sendInput, U.sender);
        expect(sendReplay).toMatchObject({ replayed: true, status: "IN_TRANSIT", version: sent.version, send_posting_group_id: sent.send_posting_group_id });
        const receiptInput = { items: [{ line_id: lineIds(t)[0]!, qty: 35 }], expected_version: sent.version, idempotency_key: key() };
        await transfers.saveReceipt(t.slug, receiptInput, U.receiver);
        expect((await transfers.send(t.slug, sendInput, U.sender)).items?.[0]).toMatchObject({ pending_qty: 0, received_qty: 0 });
    });

    test("receipt: a replay after the approval still shows the waiting check", async () => {
        const t = await inTransit();
        const input = { items: [{ line_id: lineIds(t)[0]!, qty: 30 }], expected_version: t.version, idempotency_key: key() };
        const saved = await transfers.saveReceipt(t.slug, input, U.receiver);
        await transfers.approveReceipt(t.slug, (await pendingReceiptOf(t.slug)).id, act({ expected_version: saved.version }), U.approver);

        const replay = await transfers.saveReceipt(t.slug, input, U.receiver);

        expect(replay).toMatchObject({ replayed: true, version: saved.version });
        expect(replay.receipts).toHaveLength(1);
        expect(replay.receipts?.[0]).toMatchObject({ status: "PENDING_APPROVAL" });
        expect(replay.items?.[0]).toMatchObject({ pending_qty: 30, received_qty: 0 });
    });

    test("outcome: a replay after the loss approval still shows the pending outcome", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const input = { line_id: line, kind: "LOSS" as const, qty: 5, reason: "Rusak", expected_version: t.version, idempotency_key: key() };
        const recorded = await transfers.recordResolution(t.slug, input, U.receiver);
        await transfers.approveLoss(t.slug, (await resolutionOf(t.slug)).id, act({ expected_version: recorded.version }), U.lossApprover);

        const replay = await transfers.recordResolution(t.slug, input, U.receiver);

        expect(replay).toMatchObject({ replayed: true, version: recorded.version });
        expect(replay.resolutions?.[0]).toMatchObject({ status: "PENDING", kind: "LOSS", qty: 5 });
        expect(replay.items?.[0]).toMatchObject({ pending_qty: 5, lost_qty: 0 });
    });

    test("a stored response keeps its dates as dates on a replay", async () => {
        const t = await packing();
        const input = { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 5 }], idempotency_key: key() };
        await transfers.prepare(t.slug, input, U.preparer);
        const replay = await transfers.prepare(t.slug, input, U.preparer);
        expect(replay.created_at).toBeInstanceOf(Date);
        expect(replay.timeline?.every((event) => event.created_at instanceof Date)).toBe(true);
    });
});

describe("the decider rule covers a LOSS only (B1-F2, data.md → Data rules, BR16, BR17)", () => {
    test("the recorder of a RETURN who holds the send key confirms it, and the posting succeeds", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const recorded = await resolve(t.slug, t.version, line, "RETURN", 2, U.sender);
        const id = (await resolutionOf(t.slug)).id;

        const confirmed = await transfers.confirmReturn(t.slug, id, act({ expected_version: recorded.version }), U.sender);

        expect(confirmed.resolutions?.[0]).toMatchObject({ status: "DONE", recorded_by: { email: U.sender.email }, decided_by: { email: U.sender.email } });
        expect(confirmed.items?.[0]).toMatchObject({ returned_qty: 2, pending_qty: 0 });
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(67);
        expect(await rmStock(fx.rm.id, transit.id)).toBe(33);
    });

    test("a LOSS recorder is still refused with 409, and the database CHECK still refuses the row", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const recorded = await resolve(t.slug, t.version, line, "LOSS", 2, U.lossApprover);
        const id = (await resolutionOf(t.slug)).id;

        await expect(transfers.approveLoss(t.slug, id, act({ expected_version: recorded.version }), U.lossApprover)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        await expect((async () => prisma.stockTransferResolution.update({ where: { id }, data: { status: "REJECTED", reject_reason: "x", decided_by_id: U.lossApprover.id, decided_by: U.lossApprover.email } }))())
            .rejects.toThrow(/stock_transfer_resolutions_decider_check/);
        expect((await resolutionOf(t.slug)).status).toBe("PENDING");
    });
});

describe("expected_version is required on every write to an existing transfer (B1-F1, B2-F1, D12)", () => {
    type VersionCase = { name: string; setup: () => Promise<{ slug: string; version: number; call: (version: number | undefined) => Promise<unknown> }> };
    const withKey = <T extends object>(body: T, version: number | undefined) => ({ ...body, ...(version !== undefined && { expected_version: version }), idempotency_key: key() });

    const cases: VersionCase[] = [
        { name: "submit", setup: async () => { const d = await legacyDraft([{ item: "rm", qty: 5 }]); return { slug: d.slug, version: d.version, call: (v) => rawTransfers.submit(d.slug, withKey({}, v), U.maker) }; } },
        { name: "cancel", setup: async () => { const t = await packing(); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.cancel(t.slug, withKey({ reason: "Batal" }, v), U.maker) }; } },
        { name: "prepare", setup: async () => { const t = await packing({ stock: 100 }); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.prepare(t.slug, withKey({ items: [{ line_id: lineIds(t)[0]!, prepared_qty: 5 }] }, v), U.preparer) }; } },
        { name: "request-send", setup: async () => { const t = await prepared(); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.requestSend(t.slug, withKey({}, v), U.preparer) }; } },
        { name: "approve send", setup: async () => { const t = await prepared(); const p = await transfers.requestSend(t.slug, act(), U.preparer); return { slug: t.slug, version: p.version, call: (v) => rawTransfers.approveSend(t.slug, withKey({}, v), U.approver) }; } },
        { name: "reject send", setup: async () => { const t = await prepared(); const p = await transfers.requestSend(t.slug, act(), U.preparer); return { slug: t.slug, version: p.version, call: (v) => rawTransfers.rejectSend(t.slug, withKey({ reason: "Salah" }, v), U.approver) }; } },
        { name: "send", setup: async () => { const t = await readyToSend(); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.send(t.slug, withKey({}, v), U.sender) }; } },
        { name: "save receipt", setup: async () => { const t = await inTransit(); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.saveReceipt(t.slug, { items: [{ line_id: lineIds(t)[0]!, qty: 5 }], ...(v !== undefined && { expected_version: v }), idempotency_key: key() } as never, U.receiver) }; } },
        { name: "approve receipt", setup: async () => { const t = await inTransit(); const s = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]); const id = (await pendingReceiptOf(t.slug)).id; return { slug: t.slug, version: s.version, call: (v) => rawTransfers.approveReceipt(t.slug, id, withKey({}, v), U.approver) }; } },
        { name: "reject receipt", setup: async () => { const t = await inTransit(); const s = await receipt(t.slug, t.version, [[lineIds(t)[0]!, 30]]); const id = (await pendingReceiptOf(t.slug)).id; return { slug: t.slug, version: s.version, call: (v) => rawTransfers.rejectReceipt(t.slug, id, withKey({ reason: "Salah" }, v), U.approver) }; } },
        { name: "record outcome", setup: async () => { const t = await inTransit(); return { slug: t.slug, version: t.version, call: (v) => rawTransfers.recordResolution(t.slug, { line_id: lineIds(t)[0]!, kind: "LOSS", qty: 1, reason: "Rusak", ...(v !== undefined && { expected_version: v }), idempotency_key: key() } as never, U.receiver) }; } },
        { name: "confirm return", setup: async () => { const t = await inTransit(); const r = await resolve(t.slug, t.version, lineIds(t)[0]!, "RETURN", 2); const id = (await resolutionOf(t.slug)).id; return { slug: t.slug, version: r.version, call: (v) => rawTransfers.confirmReturn(t.slug, id, withKey({}, v), U.sender) }; } },
        { name: "approve loss", setup: async () => { const t = await inTransit(); const r = await resolve(t.slug, t.version, lineIds(t)[0]!, "LOSS", 2); const id = (await resolutionOf(t.slug)).id; return { slug: t.slug, version: r.version, call: (v) => rawTransfers.approveLoss(t.slug, id, withKey({}, v), U.lossApprover) }; } },
        { name: "reject loss", setup: async () => { const t = await inTransit(); const r = await resolve(t.slug, t.version, lineIds(t)[0]!, "LOSS", 2); const id = (await resolutionOf(t.slug)).id; return { slug: t.slug, version: r.version, call: (v) => rawTransfers.rejectLoss(t.slug, id, withKey({ reason: "Salah" }, v), U.lossApprover) }; } },
        { name: "cancel outcome", setup: async () => { const t = await inTransit(); const r = await resolve(t.slug, t.version, lineIds(t)[0]!, "RETURN", 2); const id = (await resolutionOf(t.slug)).id; return { slug: t.slug, version: r.version, call: (v) => rawTransfers.cancelResolution(t.slug, id, withKey({}, v), U.receiver) }; } },
    ];

    for (const c of cases) {
        test(`${c.name}: a missing version is 422, a wrong one is 409 STALE_VERSION, and nothing changes`, async () => {
            const { slug, version, call } = await c.setup();
            const before = { version: await versionOf(slug), events: await prisma.stockTransferEvent.count({ where: { transfer: { slug } } }) };
            expect(before.version).toBe(version);

            await expect(call(undefined)).rejects.toMatchObject({ statusCode: 422 });
            await expect(call(version + 9)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

            expect(await versionOf(slug)).toBe(before.version);
            expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug } } })).toBe(before.events);
        });
    }
});

describe("every line and quantity of a request is checked, also a zero or a negative one (B1-F5)", () => {
    test("a receipt check with a foreign line of quantity 0 is refused, and so is a negative quantity", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        await expect(transfers.saveReceipt(t.slug, { items: [{ line_id: line, qty: 5 }, { line_id: crypto.randomUUID(), qty: 0 }], expected_version: t.version, idempotency_key: key() }, U.receiver))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_INVALID" });
        await expect(transfers.saveReceipt(t.slug, { items: [{ line_id: line, qty: 5 }, { line_id: line, qty: -1 }], expected_version: t.version, idempotency_key: key() }, U.receiver))
            .rejects.toMatchObject({ statusCode: 400 });
        await expect(transfers.saveReceipt(t.slug, { items: [{ line_id: line, qty: -1 }], expected_version: t.version, idempotency_key: key() }, U.receiver))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t.slug } } })).toBe(0);
    });

    test("a negative prepared quantity is a 400, not a database error", async () => {
        const t = await packing({ stock: 100 });
        await expect(transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: -1 }], idempotency_key: key() }, U.preparer))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        await expect(transfers.requestSend(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: -5 }], idempotency_key: key() }, U.preparer))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_TRANSFER_QUANTITY_INVALID" });
        expect(await statusOf(t.slug)).toBe("PACKING_LIST");
    });
});

describe("the request-send actor is a preparer too (B4-F3, BR6, A15)", () => {
    test("an actor who only submitted the prepared quantities cannot approve or reject them", async () => {
        const t = await packing({ stock: 100 });
        const prep = await transfers.prepare(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 35 }], idempotency_key: key() }, U.preparer);
        const pending = await transfers.requestSend(t.slug, act({ expected_version: prep.version }), U.editor); // no PREPARE event of U.editor

        await expect(transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.editor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        await expect(transfers.rejectSend(t.slug, act({ expected_version: pending.version, reason: "Salah" }), U.editor)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        expect(await statusOf(t.slug)).toBe("PENDING_SEND_APPROVAL");
        // The first preparer is barred as well, and a third actor decides.
        await expect(transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.preparer)).rejects.toMatchObject({ code: "STOCK_TRANSFER_ACTOR_INVALID" });
        expect((await transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.approver)).status).toBe("READY_TO_SEND");
    });

    test("an actor who used Simpan dan Ajukan (request-send with items) cannot approve or reject", async () => {
        const t = await packing({ stock: 100 });
        const pending = await transfers.requestSend(t.slug, { items: [{ line_id: lineIds(t)[0]!, prepared_qty: 30 }], expected_version: t.version, idempotency_key: key() }, U.preparer);
        expect((await prisma.stockTransferEvent.findMany({ where: { transfer: { slug: t.slug }, action: "PREPARE" } }))).toHaveLength(0);

        await expect(transfers.approveSend(t.slug, act({ expected_version: pending.version }), U.preparer)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        await expect(transfers.rejectSend(t.slug, act({ expected_version: pending.version, reason: "Salah" }), U.preparer)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_ACTOR_INVALID" });
        expect(await statusOf(t.slug)).toBe("PENDING_SEND_APPROVAL");
    });
});

describe("the T08 matrix: parallel identical calls and the payload conflict on every write (B4-F4)", () => {
    const parallel = async <T extends { replayed?: boolean }>(call: () => Promise<T>, count = 5) => {
        const results = await Promise.all(Array.from({ length: count }, () => call()));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        return results.find((result) => !result.replayed)!;
    };

    test("prepare, request-send with items, and reject send run once when called in parallel", async () => {
        const a = await packing({ stock: 100 });
        const prepareInput = { items: [{ line_id: lineIds(a)[0]!, prepared_qty: 20 }], expected_version: a.version, idempotency_key: key() };
        await parallel(() => transfers.prepare(a.slug, prepareInput, U.preparer));
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: a.slug }, action: "PREPARE" } })).toBe(1);

        const b = await packing();
        const sendInput = { items: [{ line_id: lineIds(b)[0]!, prepared_qty: 25 }], expected_version: b.version, idempotency_key: key() };
        const pending = await parallel(() => transfers.requestSend(b.slug, sendInput, U.preparer));
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: b.slug }, action: "REQUEST_SEND" } })).toBe(1);

        const rejectInput = { expected_version: pending.version, reason: "Salah", idempotency_key: key() };
        await parallel(() => transfers.rejectSend(b.slug, rejectInput, U.approver));
        expect(await prisma.stockTransferEvent.count({ where: { transfer: { slug: b.slug }, action: "REJECT_SEND" } })).toBe(1);
    });

    test("receipt save and outcome record run once in parallel; approvals and a confirm conflict on another payload", async () => {
        const t = await inTransit();
        const line = lineIds(t)[0]!;
        const receiptInput = { items: [{ line_id: line, qty: 30 }], expected_version: t.version, idempotency_key: key() };
        const saved = await parallel(() => transfers.saveReceipt(t.slug, receiptInput, U.receiver));
        expect(await prisma.stockTransferReceipt.count({ where: { transfer: { slug: t.slug } } })).toBe(1);

        const receiptId = (await pendingReceiptOf(t.slug)).id;
        const approveInput = { expected_version: saved.version, idempotency_key: key() };
        const approved = await transfers.approveReceipt(t.slug, receiptId, approveInput, U.approver);
        await expect(transfers.approveReceipt(t.slug, receiptId, { ...approveInput, expected_version: approveInput.expected_version + 9 }, U.approver)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        const lossInput = { line_id: line, kind: "LOSS" as const, qty: 2, reason: "Rusak", expected_version: approved.version, idempotency_key: key() };
        const recorded = await parallel(() => transfers.recordResolution(t.slug, lossInput, U.receiver));
        expect(await prisma.stockTransferResolution.count({ where: { transfer: { slug: t.slug } } })).toBe(1);

        const lossId = (await resolutionOf(t.slug)).id;
        const lossDecision = { expected_version: recorded.version, idempotency_key: key() };
        const lossDone = await transfers.approveLoss(t.slug, lossId, lossDecision, U.lossApprover);
        await expect(transfers.approveLoss(t.slug, lossId, { ...lossDecision, expected_version: lossDecision.expected_version + 9 }, U.lossApprover)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        const returnRecorded = await resolve(t.slug, lossDone.version, line, "RETURN", 1);
        const returnId = (await resolutionOf(t.slug, "RETURN")).id;
        const confirmInput = { expected_version: returnRecorded.version, idempotency_key: key() };
        await transfers.confirmReturn(t.slug, returnId, confirmInput, U.sender);
        await expect(transfers.confirmReturn(t.slug, returnId, { ...confirmInput, expected_version: confirmInput.expected_version + 9 }, U.sender)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});
