import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { transfers } from "../../fixtures/transfer-api.js";
import { changePolicy } from "../../../modules/application/warehouse/transfer/policy/policy.service.js";
import type { ResponseStockTransferDTO } from "../../../modules/application/warehouse/transfer/transfer.schema.js";
import { ensureSystemWarehouse, resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import {
    actorOf, cleanupTransferFixtures, newLegacyTransfer, seedFgStock, seedRmStock, seedTransferFixture, type TransferFixture,
} from "../../fixtures/transfer.js";
import { serverPeriod } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";

// S12b: this file keeps the steps of a LEGACY document that post nothing: prepare, request-send, and the send approval.
// The old FG/RM posting paths are gone: send and every later step answer 409 for a LEGACY document (the last describe).
// Actors by role. The permission keys are checked by the routes; the actor rules (BR6, BR13, BR17) live here.
const U = {
    maker: actorOf("bbbbbbbb-0000-0000-0000-000000000001", "u1-maker@test.local"),
    approver: actorOf("bbbbbbbb-0000-0000-0000-000000000002", "u2-approver@test.local"),
    receiver: actorOf("bbbbbbbb-0000-0000-0000-000000000003", "u3-receiver@test.local"),
    preparer: actorOf("bbbbbbbb-0000-0000-0000-000000000004", "u4-preparer@test.local"),
    editor: actorOf("bbbbbbbb-0000-0000-0000-000000000005", "u5-editor@test.local"),
    sender: actorOf("bbbbbbbb-0000-0000-0000-000000000006", "u6-sender@test.local"),
};
const SYSTEM_ADMIN = { ...actorOf("bbbbbbbb-0000-0000-0000-000000000008", "sys@test.local"), is_system: true };

let fx: TransferFixture;
beforeEach(async () => { await cleanupTransferFixtures(); await resetTransferPolicy(); fx = await seedTransferFixture(); await ensureSystemWarehouse(); });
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

// S12b: the old FG/RM ledger takes no posting. A LEGACY document that reaches READY_TO_SEND answers 409 at the send,
// changes no balance, and moves no status. (S12a leaves no open LEGACY document; this guards a document that was missed.)
describe("a LEGACY document has no send path (S12b)", () => {
    test("send of a READY_TO_SEND LEGACY document answers 409 STOCK_TRANSFER_STATE_INVALID and writes nothing", async () => {
        const ready = await readyToSend();
        await expect(transfers.send(ready.slug, act({ expected_version: ready.version }), U.sender))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_STATE_INVALID" });
        expect(await statusOf(ready.slug)).toBe("READY_TO_SEND");
        expect(await versionOf(ready.slug)).toBe(ready.version);
        expect(await rmStock(fx.rm.id, fx.source.id)).toBe(100);
        expect(await prisma.stockMovement.count({ where: { location_id: fx.source.id } })).toBe(0);
    });
});
