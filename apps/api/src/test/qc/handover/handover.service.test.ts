import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QueryQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { TEST_STAFF_ID } from "../../setup.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, seedQcContext, seedQcWarehouse, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { seedLotInCategory } from "../qc-category.fixture.js";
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

    test("the source must be the QC warehouse of the lot; QC picks any RM destination (BR7)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const otherQc = await seedQcWarehouse();
        await expect(handoverService.create(draftInput(lot, 5, { source: otherQc.slug }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        expect(await prisma.qCHandover.count()).toBe(0);
        // The destination of another PO is allowed now: the lot and the PO no longer pin it.
        const other = await seedCountedLot({ qty: 10, good: 10 });
        const { handover } = await handoverService.create(draftInput(lot, 5, { destination: other.ctx.destination.slug }), SYSTEM_ACTOR);
        expect(handover.destination_warehouse.slug).toBe(other.ctx.destination.slug);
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

describe("Handover list rows (ADR 0026 §3: output pinned literally)", () => {
    test("item_count, total_qty, and every row field match the pinned output across DRAFT, PENDING, CANCELLED, and RECEIVED", async () => {
        const keys = [
            PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
            PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, ...LOCAL_PURCHASE_KEYS,
        ];
        const maker = staffActor(keys, "44444444-0000-0000-0000-000000000001", "list-maker@test.local");
        const qcHead = staffActor(keys, "44444444-0000-0000-0000-000000000002", "list-qc@test.local");
        const rmHead = staffActor(keys, "44444444-0000-0000-0000-000000000003", "list-rm@test.local");
        const rmClerk = staffActor(keys, "44444444-0000-0000-0000-000000000004", "list-clerk@test.local");
        const make = async (lot: CountedLot, qty: number, notes?: string) => (await handoverService.create({ ...draftInput(lot, qty), ...(notes && { notes }) }, maker)).handover;

        // Draft with two lots: item_count 2, total_qty 50.
        const ctx = await seedQcContext({ ordered: [50] });
        const first = { ctx, ...(await receiveAndCount(ctx, 30, { good: 30 })) };
        const second = await receiveAndCount(ctx, 20, { good: 20 });
        const draft = (await handoverService.create(draftInput(first, 0, {
            items: [{ lot_slug: first.lotSlug, expected_lot_version: 3, qty: 30 }, { lot_slug: second.lotSlug, expected_lot_version: 3, qty: 20 }],
        }), maker)).handover;
        // Cancelled.
        const cancelled = (await handoverService.cancel((await make(await seedCountedLot({ qty: 10, good: 10 }), 7)).slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah",
        }, maker)).handover;
        // Pending QC approval, with notes.
        const pendingDraft = await make(await seedCountedLot({ qty: 12, good: 12 }), 12, "Catatan");
        const pending = (await handoverService.submit(pendingDraft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        // Received: surrendered_by and received_by are set.
        const draftR = await make(await seedCountedLot({ qty: 15, good: 15 }), 9);
        const submittedR = (await handoverService.submit(draftR.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qcR = (await handoverService.approveQc(draftR.slug, { expected_version: submittedR.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
        const rmR = (await handoverService.approveRm(draftR.slug, { expected_version: qcR.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
        const received = (await handoverService.receive(draftR.slug, {
            expected_version: rmR.version, expected_revision: rmR.revision, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
        }, rmClerk)).handover;

        expect([draft.status, cancelled.status, pending.status, received.status]).toEqual(["DRAFT", "CANCELLED", "PENDING_QC_APPROVAL", "RECEIVED"]);
        // Literal output captured from the code before the shared list/detail mapper (T4). Generated ids, names, and timestamps use matchers.
        const text = expect.any(String);
        // The expected values use matchers and plain strings, so they are not assignable to the DTO types: pass them through `pinned`.
        const pinned = (value: unknown) => value as never;
        const stamp = expect.any(Date);
        const number = expect.stringMatching(/^QCH-\d{6}-\d{5}$/);
        const handoverFields = (slug: string, overrides: Record<string, unknown>) => ({
            cancel_reason: null, cancelled_at: null, cancelled_by: null, created_at: stamp, created_by: "list-maker@test.local", destination_kind: "RM",
            destination_warehouse: { name: text, slug: text }, handover_number: number, notes: null, occurred_on: jakartaDate(), pending_stage: null,
            receive_posting_group_id: null, received_at: null, received_by: null, reverse_posting_group_id: null, reverse_reason: null, reversed_at: null,
            reversed_by: null, revision: 1, slug, source_warehouse: { name: text, slug: text }, surrendered_by: null, updated_at: stamp, ...overrides,
        });
        const expectedRows = [
            handoverFields(draft.slug, { status: "DRAFT", version: 1, summary: { item_count: 2, total_qty: 50 } }),
            handoverFields(cancelled.slug, { status: "CANCELLED", version: 2, summary: { item_count: 1, total_qty: 7 }, cancel_reason: "Salah", cancelled_at: stamp, cancelled_by: "list-maker@test.local" }),
            handoverFields(pending.slug, { status: "PENDING_QC_APPROVAL", version: 2, summary: { item_count: 1, total_qty: 12 }, notes: "Catatan", pending_stage: "QC" }),
            handoverFields(received.slug, {
                status: "RECEIVED", version: 5, summary: { item_count: 1, total_qty: 9 }, receive_posting_group_id: text, received_at: stamp,
                received_by: { email: "list-clerk@test.local", id: "44444444-0000-0000-0000-000000000004", name: "list-clerk@test.local" },
                surrendered_by: { id: TEST_STAFF_ID, name: "staff@test.local" },
            }),
        ];

        const list = await handoverService.list(QueryQCHandoverSchema.parse({ take: 500 }), SYSTEM_ACTOR);
        expect(list.total).toBe(4);
        expect(list.take).toBe(500);
        // Newest first; a list row has no items, approvals, timeline, or attachments.
        expect(list.items).toEqual(pinned([...expectedRows].reverse()));

        const lotView = (version: number) => ({
            destination_kind: "RM", destination_warehouse: { name: text, slug: text }, fg: null, incoming_number: expect.stringMatching(/^QCI-\d{6}-\d{5}$/),
            incoming_slug: text, lot_code: expect.stringMatching(/^LOT-\d{6}-\d{5}$/), po_number: text, po_slug: text, qc_warehouse: { name: text, slug: text },
            rm: { code: text, name: text, slug: text, uom: "KG" }, sj_number: text, slug: text, supplier_batch: null, version,
        });
        const timelineEntry = (actor_email: string, event_type: string) => ({ actor_email, created_at: stamp, event_type, lot_slug: null, slug: text });
        const approval = (stage: "QC" | "RM", email: string, id: string) => ({
            actor: { email, id, name: email }, created_at: stamp, decision: "APPROVED", effective: true, reason: null, revision: 1, slug: text, stage,
        });

        // Detail of the RECEIVED handover: one item, two effective approvals, five timeline entries.
        expect(await handoverService.detail(received.slug, SYSTEM_ACTOR)).toEqual(pinned({
            ...expectedRows[3],
            items: [{ fg: null, lot: lotView(5), qty: 9, slug: text }],
            approvals: [approval("QC", "list-qc@test.local", "44444444-0000-0000-0000-000000000002"), approval("RM", "list-rm@test.local", "44444444-0000-0000-0000-000000000003")],
            timeline: [
                timelineEntry("list-maker@test.local", "HANDOVER_CREATED"), timelineEntry("list-maker@test.local", "HANDOVER_SUBMITTED"),
                timelineEntry("list-qc@test.local", "HANDOVER_QC_APPROVED"), timelineEntry("list-rm@test.local", "HANDOVER_RM_APPROVED"), timelineEntry("list-clerk@test.local", "HANDOVER_RECEIVED"),
            ],
            attachments: [],
        }));
        // Detail of the DRAFT handover: two items, no approvals. Both items share one created_at, so their order is the random id order: sort by qty.
        const draftDetail = await handoverService.detail(draft.slug, SYSTEM_ACTOR);
        expect({ ...draftDetail, items: [...draftDetail.items!].sort((left, right) => right.qty - left.qty) }).toEqual(pinned({
            ...expectedRows[0],
            items: [{ fg: null, lot: lotView(4), qty: 30, slug: text }, { fg: null, lot: lotView(4), qty: 20, slug: text }],
            approvals: [],
            timeline: [timelineEntry("list-maker@test.local", "HANDOVER_CREATED")],
            attachments: [],
        }));
    });
});

describe("Handover list category scope (ADR 0026 §3, Q1)", () => {
    const query = { page: 1, take: 25, sortBy: "created_at" as const, sortOrder: "desc" as const };
    const ALL_READ_KEYS = [PERMISSIONS.qc.handoverRead, "purchase:po:local:read", "purchase:po:import:read", "purchase:po:fragrance:read"];
    const draft = async (lot: CountedLot) => (await handoverService.create(draftInput(lot, 1), SYSTEM_ACTOR)).handover.slug;

    test("an actor with all three read keys and a system actor list the same handovers and total", async () => {
        const slugs = [await draft(await seedCountedLot({ qty: 10, good: 10 })), await draft(await seedCountedLot({ qty: 10, good: 10, category: "IMPORT" })), await draft(await seedCountedLot({ qty: 10, good: 10, category: "FRAGRANCE" }))];
        const all = await handoverService.list(query, staffActor(ALL_READ_KEYS));
        const system = await handoverService.list(query, SYSTEM_ACTOR);
        expect(all.total).toBe(3);
        expect([...all.items.map((item) => item.slug)].sort()).toEqual([...slugs].sort());
        expect(all.items).toEqual(system.items);
        expect(system.total).toBe(3);
    });

    test("a LOCAL-only actor does not see a handover of an IMPORT or FRAGRANCE PO", async () => {
        const local = await draft(await seedCountedLot({ qty: 10, good: 10 }));
        await draft(await seedCountedLot({ qty: 10, good: 10, category: "IMPORT" }));
        await draft(await seedCountedLot({ qty: 10, good: 10, category: "FRAGRANCE" }));
        const result = await handoverService.list(query, staffActor([PERMISSIONS.qc.handoverRead, ...LOCAL_PURCHASE_KEYS]));
        expect(result.items.map((item) => item.slug)).toEqual([local]);
        expect(result.total).toBe(1);
    });

    test("a handover with lots of LOCAL and FRAGRANCE stays hidden from a LOCAL + IMPORT actor, and the total matches", async () => {
        const ctx = await seedQcContext({ ordered: [30] });
        const first = { ctx, ...(await receiveAndCount(ctx, 30, { good: 30 })) };
        const second = await seedLotInCategory(ctx, "FRAGRANCE", 20, 20);
        const mixed = (await handoverService.create(draftInput(first, 0, {
            items: [{ lot_slug: first.lotSlug, expected_lot_version: 3, qty: 1 }, { lot_slug: second.lotSlug, expected_lot_version: 3, qty: 1 }],
        }), SYSTEM_ACTOR)).handover.slug;
        const pureLocal = await draft(await seedCountedLot({ qty: 10, good: 10 }));
        const hidden = await handoverService.list(query, staffActor([PERMISSIONS.qc.handoverRead, "purchase:po:local:read", "purchase:po:import:read"]));
        expect(hidden.items.map((item) => item.slug)).toEqual([pureLocal]);
        expect(hidden.total).toBe(1);
        const visible = await handoverService.list(query, staffActor(ALL_READ_KEYS));
        expect(visible.items.map((item) => item.slug).sort()).toEqual([mixed, pureLocal].sort());
        expect(visible.total).toBe(2);
    });
});
