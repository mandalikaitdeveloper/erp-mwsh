import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../config/prisma.js";
import * as handoverService from "../../modules/application/qc/handover/handover.service.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import { TEST_STAFF_ID } from "../setup.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    jakartaPeriod,
    LOCAL_PURCHASE_KEYS,
    seedFgOnlyContext,
    seedKtContext,
    seedQcContext,
    staffActor,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming/incoming.fixture.js";
import { receiveAndCount } from "./qc-flow.fixture.js";

// Item master T17 (plan: IM9, IM10, IM18, AC4, AC10, AC19, AB16): the QC chain runs on items. An item
// bought through a PO waits in the QC warehouse, takes its decision, and is handed over as the same item.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "33333333-0000-0000-0000-000000000021", "im-maker@test.local");
const qcHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000022", "im-qc-head@test.local");
const rmHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000023", "im-rm-head@test.local");

const receiveInput = (ctx: QcContext, qty: number) => ({
    expected_version: 1,
    expected_po_version: 1,
    idempotency_key: crypto.randomUUID(),
    received_on: jakartaDate(),
    items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: qty }],
});

const handOver = async (ctx: QcContext, lotSlug: string, qty: number) => {
    const draft = (await handoverService.create({
        source_warehouse_slug: ctx.qcWarehouse.slug, destination_warehouse_slug: ctx.destination.slug, occurred_on: jakartaDate(),
        idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lotSlug, expected_lot_version: 3, qty }],
    }, maker)).handover;
    const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
    const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
    return (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
};
const receiveHandover = (handover: { slug: string; version: number; revision: number }) =>
    handoverService.receive(handover.slug, {
        expected_version: handover.version, expected_revision: handover.revision,
        idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
    }, rmHead);

describe("AC19 FG-only item through the QC chain (IM10)", () => {
    test("receives as HOLD in the QC warehouse, takes decision GOOD, and the handover posts it to the FG warehouse", async () => {
        const ctx = await seedFgOnlyContext({ ordered: [100] });
        const itemId = ctx.po.rm_ids[0]!;
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: itemId } })).toBe(0);

        const held = await receiveAndCount(ctx, 100);
        expect(held.incoming.destination_kind).toBe("FG");
        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);

        const lot = held.incoming.items![0]!.lots[0]!;
        const counted = await incomingService.recordDecisions(held.incoming.slug, {
            expected_version: held.incoming.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: held.lotSlug, expected_lot_version: lot.version, good_qty: 90, reject_qty: 10, reason: "Reject" }],
        }, SYSTEM_ACTOR);
        expect(counted.incoming.items?.[0]?.lots[0]).toMatchObject({ good_qty: 90, reject_qty: 10, hold_qty: 0 });
        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(0);
        const approved = await handOver(ctx, held.lotSlug, 90);
        await receiveHandover(approved);

        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(itemId, ctx.destination.id, "GOOD", jakartaPeriod())).toBe(90);
        const stored = await prisma.qCHandoverItem.findFirstOrThrow({ where: { handover: { slug: approved.slug } } });
        expect(stored.fg_id).toBe(itemId);
    });

    test("a fractional quantity of the FG-only item is refused with 422 STOCK_QTY_NOT_WHOLE and posts nothing", async () => {
        const ctx = await seedFgOnlyContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, 10.5), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
    });
});

describe("AC4 dual-role item through the QC handover", () => {
    test("receive moves the item balance from the QC warehouse to the FG warehouse; reverse moves it back by the stored item", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const itemId = ctx.po.rm_ids[0]!;
        const counted = await receiveAndCount(ctx, 100, { good: 90, reject: 10 });
        const approved = await handOver(ctx, counted.lotSlug, 90);
        const { handover: received } = await receiveHandover(approved);
        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(itemId, ctx.destination.id, "GOOD", jakartaPeriod())).toBe(90);

        await handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead);
        expect(await balanceOf(itemId, ctx.destination.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(90);
    });
});

describe("AC10 reverse of a handover received before the release (IM18)", () => {
    test("posts the item of the stored fg_id although the roles of the item changed since", async () => {
        const ctx = await seedFgOnlyContext({ ordered: [100] });
        const itemId = ctx.po.rm_ids[0]!;
        const counted = await receiveAndCount(ctx, 100, { good: 90, reject: 10 });
        const approved = await handOver(ctx, counted.lotSlug, 90);
        const { handover: received } = await receiveHandover(approved);
        // After the release the item may carry other roles; the reverse reads the stored identity only.
        await prisma.rawMaterialDetail.create({ data: { item_id: itemId } });
        await prisma.warehouse.update({ where: { id: ctx.destination.id }, data: { type: ["FINISH_GOODS", "RAW_MATERIAL"] } });
        await handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead);
        expect(await balanceOf(itemId, ctx.destination.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(itemId, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(90);
    });
});

describe("IM9, IM25, N3: the QC document follows the item roles under the item lock", () => {
    test("a general item (no role) cannot enter QC Incoming", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        await prisma.rawMaterialDetail.deleteMany({ where: { item_id: ctx.po.rm_ids[0]! } });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("an FG warehouse destination refuses an item without the FG role", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        await prisma.finishGoodDetail.deleteMany({ where: { item_id: ctx.po.rm_ids[0]! } });
        await expect(incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
    });

    test("an RM warehouse destination takes decimals for an RM-only item and whole numbers for a dual-role item (IM9)", async () => {
        const rmOnly = await seedQcContext({ ordered: [100] });
        const { incoming: first } = await incomingService.create(createInput(rmOnly, { items: [{ po_item_slug: rmOnly.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        await incomingService.receive(first.slug, receiveInput(rmOnly, 10.5), SYSTEM_ACTOR);
        expect(await balanceOf(rmOnly.po.rm_ids[0]!, rmOnly.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(10.5);

        const dual = await seedQcContext({ ordered: [100] });
        await prisma.finishGoodDetail.create({ data: { item_id: dual.po.rm_ids[0]! } });
        const { incoming: second } = await incomingService.create(createInput(dual, { items: [{ po_item_slug: dual.po.po_item_slugs[0]!, sj_qty: 100 }] }), SYSTEM_ACTOR);
        await expect(incomingService.receive(second.slug, receiveInput(dual, 10.5), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        expect(await balanceOf(dual.po.rm_ids[0]!, dual.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
    });

    test("a role removal that holds the item lock decides before the QC create reads the roles (held-lock race)", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const itemId = ctx.po.rm_ids[0]!;
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const remover = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
            locked();
            await held;
            await tx.finishGoodDetail.update({ where: { item_id: itemId }, data: { removed_at: new Date() } });
        });
        await lockTaken;
        let settled = false;
        const creating = incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR)
            .then(() => { settled = true; }, () => { settled = true; });
        await Bun.sleep(400);
        expect(settled).toBe(false);
        release();
        await remover;
        await creating;
        // The create read the committed roles after the wait: no FG role, so no FG-destination Incoming exists.
        expect(await prisma.qCIncoming.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });
});
