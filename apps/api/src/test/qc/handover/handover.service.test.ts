import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, seedQcContext, seedQcWarehouse, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { lotState, receiveAndCount, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const draftInput = (lot: CountedLot, qty: number, overrides: Partial<{ source: string; destination: string; version: number; key: string; items: Array<{ lot_slug: string; expected_lot_version: number; qty: number }> }> = {}) => ({
    source_warehouse_slug: overrides.source ?? lot.ctx.qcWarehouse.slug,
    destination_warehouse_slug: overrides.destination ?? lot.ctx.destination.slug,
    occurred_on: jakartaDate(),
    idempotency_key: overrides.key ?? crypto.randomUUID(),
    items: overrides.items ?? [{ lot_slug: lot.lotSlug, expected_lot_version: overrides.version ?? 3, qty }],
});

describe("Handover draft and GOOD allocation (QC-14, QC-17, QC-24)", () => {
    test("a draft allocates only GOOD; physical stock does not move before receive", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 80 });
        await expect(handoverService.create(draftInput(lot, 81), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        const { handover, replayed } = await handoverService.create(draftInput(lot, 80), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(handover).toMatchObject({ status: "DRAFT", version: 1, revision: 1, pending_stage: null, summary: { item_count: 1, total_qty: 80 } });
        expect(handover.handover_number).toMatch(/^QCH-\d{6}-\d{5}$/);
        expect(handover.source_warehouse.slug).toBe(lot.ctx.qcWarehouse.slug);
        expect(handover.destination_warehouse.slug).toBe(lot.ctx.destination.slug);
        expect(handover.items?.[0]).toMatchObject({ qty: 80, lot: { slug: lot.lotSlug, po_slug: lot.ctx.po.po_slug } });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 80, allocated: 80, version: 4 });
        const period = jakartaPeriod();
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(80);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", period)).toBeNull();
        // The allocated quantity is not free for a second draft.
        await expect(handoverService.create(draftInput(lot, 1, { version: 4 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(handover.timeline?.map((event) => event.event_type)).toEqual(["HANDOVER_CREATED"]);
    });

    test("the source must be the QC warehouse of the lot and the destination must be the RM destination of its PO", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const otherQc = await seedQcWarehouse();
        await expect(handoverService.create(draftInput(lot, 5, { source: otherQc.slug }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        const other = await seedCountedLot({ qty: 10, good: 10 });
        await expect(handoverService.create(draftInput(lot, 5, { destination: other.ctx.destination.slug }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DESTINATION_MISMATCH", statusCode: 400 });
        // One document has one QC source and one RM destination; lots of another destination cannot join.
        await expect(handoverService.create(draftInput(lot, 5, {
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }, { lot_slug: other.lotSlug, expected_lot_version: 3, qty: 5 }],
        }), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.qCHandover.count()).toBe(0);
    });

    test("one document carries several lots of the same destination", async () => {
        const ctx = await seedQcContext({ ordered: [50] });
        const lot = { ctx, ...(await receiveAndCount(ctx, 30, { good: 30 })) };
        const second = await receiveAndCount(ctx, 20, { good: 20 });
        const { handover } = await handoverService.create(draftInput(lot, 0, {
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 30 }, { lot_slug: second.lotSlug, expected_lot_version: 3, qty: 20 }],
        }), SYSTEM_ACTOR);
        expect(handover.summary).toEqual({ item_count: 2, total_qty: 50 });
    });

    test("revision of quantity returns to DRAFT, increments the revision, and re-allocates atomically", async () => {
        const lot = await seedCountedLot({ qty: 50, good: 50 });
        const draft = (await handoverService.create(draftInput(lot, 20), SYSTEM_ACTOR)).handover;
        const submitted = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR)).handover;
        expect(submitted).toMatchObject({ status: "PENDING_QC_APPROVAL", pending_stage: "QC", revision: 1, version: 2 });
        const revised = (await handoverService.revise(draft.slug, {
            expected_version: 2, idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 4, qty: 35 }],
        }, SYSTEM_ACTOR)).handover;
        expect(revised).toMatchObject({ status: "DRAFT", revision: 2, version: 3, summary: { total_qty: 35 } });
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 35 });
        // A notes-only edit keeps the revision.
        const noted = (await handoverService.revise(draft.slug, { expected_version: 3, idempotency_key: crypto.randomUUID(), notes: "Catatan" }, SYSTEM_ACTOR)).handover;
        expect(noted).toMatchObject({ revision: 2, version: 4, notes: "Catatan" });
        await expect(handoverService.revise(draft.slug, { expected_version: 3, idempotency_key: crypto.randomUUID(), notes: "Lama" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
    });

    test("cancel releases the allocation and the document cannot move afterwards", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create(draftInput(lot, 10), SYSTEM_ACTOR)).handover;
        const cancelled = (await handoverService.cancel(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Tidak jadi" }, SYSTEM_ACTOR)).handover;
        expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "Tidak jadi" });
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 0, good: 10 });
        await expect(handoverService.submit(draft.slug, { expected_version: 2, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await expect(handoverService.cancel(draft.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "Lagi" }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("two concurrent drafts and an issue racing a draft never use the same GOOD quantity (QC-14, QC-22)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const drafts = await Promise.allSettled([
            handoverService.create(draftInput(lot, 7), SYSTEM_ACTOR),
            handoverService.create(draftInput(lot, 7), SYSTEM_ACTOR),
        ]);
        expect(drafts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 7 });

        const raced = await seedCountedLot({ qty: 10, good: 10 });
        const results = await Promise.allSettled([
            handoverService.create(draftInput(raced, 7), SYSTEM_ACTOR),
            issueService.create({
                type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab", reason: "Uji",
                idempotency_key: crypto.randomUUID(), items: [{ lot_slug: raced.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 7 }],
            }, SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const state = await lotState(raced.lotSlug);
        expect(state.allocated + state.issued).toBe(7);
        expect(state.good - state.allocated).toBe(3);
    });

    test("an identical retry replays; the same key with another payload is a conflict", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const input = draftInput(lot, 4);
        const first = await handoverService.create(input, SYSTEM_ACTOR);
        const retry = await handoverService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.handover.slug).toBe(first.handover.slug);
        await expect(handoverService.create({ ...input, notes: "lain" }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 4 });
    });

    test("a retry after a cancel returns the first result, not the current aggregate (F4)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const input = draftInput(lot, 4);
        const first = await handoverService.create(input, SYSTEM_ACTOR);
        await handoverService.cancel(first.handover.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Tidak jadi" }, SYSTEM_ACTOR);
        const retry = await handoverService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.handover).toEqual(first.handover);
        expect(retry.handover).toMatchObject({ status: "DRAFT", version: 1 });
    });

    test("document numbers keep increasing past 99,999 in one month (SEC-QC-07)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = async () => (await handoverService.create(draftInput(lot, 1, { version: (await lotState(lot.lotSlug)).version }), SYSTEM_ACTOR)).handover;
        const first = await draft();
        const head = first.handover_number.slice(0, -5);
        await prisma.qCHandover.update({ where: { slug: first.slug }, data: { handover_number: `${head}99999` } });
        expect((await draft()).handover_number).toBe(`${head}100000`);
        expect((await draft()).handover_number).toBe(`${head}100001`);
    });

    test("a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const keys = [PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite];
        const input = draftInput(lot, 4);
        const first = await handoverService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        await expect(handoverService.create(input, staffActor(keys))).rejects.toMatchObject({ statusCode: 403 });
        const retry = await handoverService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        expect(retry).toMatchObject({ replayed: true, handover: { slug: first.handover.slug } });
    });

    test("a retry checks the categories of the stored lots after a revision replaced them (F6)", async () => {
        const imported = await seedCountedLot({ qty: 10, good: 10, category: "IMPORT" });
        // A LOCAL lot in the same QC warehouse and RM destination, so one document can carry it.
        const localCtx = { ...(await seedQcContext({ ordered: [10] })), qcWarehouse: imported.ctx.qcWarehouse, destination: imported.ctx.destination };
        await prisma.purchaseOrder.update({ where: { id: localCtx.po.po_id }, data: { destination_warehouse_id: imported.ctx.destination.id } });
        const local = await receiveAndCount(localCtx, 10, { good: 10 });

        const keys = [PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite];
        const both = staffActor([...keys, ...LOCAL_PURCHASE_KEYS, PERMISSIONS.purchase.importRead]);
        const input = draftInput(imported, 4);
        const first = await handoverService.create(input, both);
        const reviseInput = { expected_version: 1, idempotency_key: crypto.randomUUID(), items: [{ lot_slug: local.lotSlug, expected_lot_version: 3, qty: 4 }] };
        const revised = await handoverService.revise(first.handover.slug, reviseInput, both);
        expect(revised.handover.items?.map((item) => item.lot.slug)).toEqual([local.lotSlug]);

        // The actor keeps LOCAL and the handover keys but loses the IMPORT read key.
        const localOnly = staffActor([...keys, ...LOCAL_PURCHASE_KEYS]);
        await expect(handoverService.create(input, localOnly)).rejects.toMatchObject({ statusCode: 403 });
        expect(await handoverService.revise(first.handover.slug, reviseInput, localOnly)).toEqual({ handover: revised.handover, replayed: true });
        expect(await handoverService.create(input, both)).toEqual({ handover: first.handover, replayed: true });
    });
});
