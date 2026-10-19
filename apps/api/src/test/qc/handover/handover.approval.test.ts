import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import type { RequestUser } from "../../../types/index.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor } from "../incoming/incoming.fixture.js";
import { lotState, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const HANDOVER_KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverCancel, ...LOCAL_PURCHASE_KEYS,
];
// Distinct actors (maker, QC checker, RM checker); permission is not the business guard.
const maker = staffActor(HANDOVER_KEYS, "11111111-0000-0000-0000-000000000001", "maker@test.local");
const qcHead = staffActor(HANDOVER_KEYS, "11111111-0000-0000-0000-000000000002", "qc-head@test.local");
const rmHead = staffActor(HANDOVER_KEYS, "11111111-0000-0000-0000-000000000003", "rm-head@test.local");
const systemMaker: RequestUser = { id: "11111111-0000-0000-0000-000000000009", role: "superadmin", perms: [], email: "system-maker@test.local", is_system: true };

const submitted = async (lot: CountedLot, qty: number, creator: RequestUser = maker) => {
    const draft = (await handoverService.create({
        source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
        idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty }],
    }, creator)).handover;
    return (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, creator)).handover;
};
const decision = (handover: { version: number; revision: number }, key = crypto.randomUUID()) => ({
    expected_version: handover.version, expected_revision: handover.revision, idempotency_key: key,
});

describe("Sequential approvals and maker-checker (QC-15, QC-16)", () => {
    test("the RM stage cannot precede the QC stage; the maker and one actor for both stages are refused", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const pending = await submitted(lot, 10);
        await expect(handoverService.approveRm(pending.slug, decision(pending), rmHead)).rejects.toMatchObject({ code: "QC_STATE_INVALID", statusCode: 400 });
        await expect(handoverService.approveQc(pending.slug, decision(pending), maker)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID", statusCode: 400 });
        const qcApproved = (await handoverService.approveQc(pending.slug, decision(pending), qcHead)).handover;
        expect(qcApproved).toMatchObject({ status: "PENDING_RM_APPROVAL", pending_stage: "RM", version: pending.version + 1 });
        await expect(handoverService.approveRm(pending.slug, decision(qcApproved), qcHead)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID" });
        await expect(handoverService.approveRm(pending.slug, decision(qcApproved), maker)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID" });
        const approved = (await handoverService.approveRm(pending.slug, decision(qcApproved), rmHead)).handover;
        expect(approved).toMatchObject({ status: "APPROVED", pending_stage: null });
        expect(approved.approvals?.map((row) => [row.stage, row.decision, row.actor.email, row.revision, row.effective])).toEqual([
            ["QC", "APPROVED", "qc-head@test.local", 1, true],
            ["RM", "APPROVED", "rm-head@test.local", 1, true],
        ]);
        expect(approved.timeline?.map((event) => event.event_type)).toEqual(["HANDOVER_CREATED", "HANDOVER_SUBMITTED", "HANDOVER_QC_APPROVED", "HANDOVER_RM_APPROVED"]);
    });

    test("is_system skips permission keys only: a system maker still cannot approve its own document", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const pending = await submitted(lot, 5, systemMaker);
        await expect(handoverService.approveQc(pending.slug, decision(pending), systemMaker)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID" });
        const qcApproved = (await handoverService.approveQc(pending.slug, decision(pending), { ...qcHead, is_system: true, perms: [] })).handover;
        await expect(handoverService.approveRm(pending.slug, decision(qcApproved), { ...qcHead, is_system: true, perms: [] }))
            .rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID" });
    });

    test("the author of a material revision cannot decide that revision at the QC or the RM stage (SEC-QC-01)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const reviser = staffActor(HANDOVER_KEYS, "11111111-0000-0000-0000-000000000005", "reviser@test.local");
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }],
        }, maker)).handover;
        // The reviser changes the quantity of the maker's draft: revision 2 has the reviser as its author.
        const revised = (await handoverService.revise(draft.slug, {
            expected_version: draft.version, idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: (await lotState(lot.lotSlug)).version, qty: 6 }],
        }, reviser)).handover;
        expect(revised.revision).toBe(2);
        const pending = (await handoverService.submit(draft.slug, { expected_version: revised.version, idempotency_key: crypto.randomUUID() }, maker)).handover;

        await expect(handoverService.approveQc(draft.slug, decision(pending), reviser)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID", statusCode: 400 });
        await expect(handoverService.reject(draft.slug, { ...decision(pending), reason: "Revisi sendiri" }, reviser))
            .rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID", statusCode: 400 });
        const qcApproved = (await handoverService.approveQc(draft.slug, decision(pending), qcHead)).handover;
        expect(qcApproved.status).toBe("PENDING_RM_APPROVAL");
        await expect(handoverService.approveRm(draft.slug, decision(qcApproved), reviser)).rejects.toMatchObject({ code: "QC_APPROVAL_ACTOR_INVALID", statusCode: 400 });
        const approved = (await handoverService.approveRm(draft.slug, decision(qcApproved), rmHead)).handover;
        expect(approved.status).toBe("APPROVED");
    });

    test("a notes-only revision keeps the revision and its author; that actor can still decide", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 5 }],
        }, maker)).handover;
        const noted = (await handoverService.revise(draft.slug, { expected_version: draft.version, idempotency_key: crypto.randomUUID(), notes: "Catatan QC" }, qcHead)).handover;
        expect(noted.revision).toBe(1);
        const pending = (await handoverService.submit(draft.slug, { expected_version: noted.version, idempotency_key: crypto.randomUUID() }, maker)).handover;
        expect((await handoverService.approveQc(draft.slug, decision(pending), qcHead)).handover.status).toBe("PENDING_RM_APPROVAL");
    });

    test("a reject needs the key of the active stage, even for a user who holds the other stage key", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const pending = await submitted(lot, 5);
        const rmOnly = staffActor([PERMISSIONS.qc.handoverApproveRm, ...LOCAL_PURCHASE_KEYS], "11111111-0000-0000-0000-000000000004", "rm-only@test.local");
        await expect(handoverService.reject(pending.slug, { ...decision(pending), reason: "Salah" }, rmOnly)).rejects.toMatchObject({ statusCode: 403 });
    });

    test("a wrong revision or version is refused and an identical decision retry replays (QC-22)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const pending = await submitted(lot, 5);
        await expect(handoverService.approveQc(pending.slug, { ...decision(pending), expected_revision: 2 }, qcHead)).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        await expect(handoverService.approveQc(pending.slug, { ...decision(pending), expected_version: 1 }, qcHead)).rejects.toMatchObject({ code: "STALE_VERSION" });
        const input = decision(pending);
        const first = await handoverService.approveQc(pending.slug, input, qcHead);
        const retry = await handoverService.approveQc(pending.slug, input, qcHead);
        expect(retry.replayed).toBe(true);
        expect(retry.handover.version).toBe(first.handover.version);
        expect(await prisma.qCApproval.count({ where: { handover: { slug: pending.slug } } })).toBe(1);
        await expect(handoverService.approveQc(pending.slug, decision(first.handover), qcHead)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });
});

describe("Rejection, revision, and stock neutrality (QC-17, QC-18)", () => {
    test("approval moves no stock; a reject releases the allocation; resubmission needs both stages again", async () => {
        const lot = await seedCountedLot({ qty: 20, good: 20 });
        const period = jakartaPeriod();
        const before = await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period);
        const pending = await submitted(lot, 15);
        const qcApproved = (await handoverService.approveQc(pending.slug, decision(pending), qcHead)).handover;
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(before);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.destination.id, "GOOD", period)).toBeNull();
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 20, allocated: 15 });

        await expect(handoverService.reject(pending.slug, decision(qcApproved) as never, rmHead)).rejects.toMatchObject({ statusCode: 400 });
        const rejected = (await handoverService.reject(pending.slug, { ...decision(qcApproved), reason: "Label tidak sesuai" }, rmHead)).handover;
        expect(rejected).toMatchObject({ status: "REJECTED", pending_stage: null });
        expect(rejected.approvals?.at(-1)).toMatchObject({ stage: "RM", decision: "REJECTED", reason: "Label tidak sesuai", effective: true });
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 0 });

        const revised = (await handoverService.revise(pending.slug, {
            expected_version: rejected.version, idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: (await lotState(lot.lotSlug)).version, qty: 12 }],
        }, maker)).handover;
        expect(revised).toMatchObject({ status: "DRAFT", revision: 2 });
        expect(revised.approvals?.every((row) => row.effective === false)).toBe(true);
        expect(revised.approvals).toHaveLength(2);
        expect(await lotState(lot.lotSlug)).toMatchObject({ allocated: 12 });

        const resubmitted = (await handoverService.submit(pending.slug, { expected_version: revised.version, idempotency_key: crypto.randomUUID() }, maker)).handover;
        await expect(handoverService.approveRm(pending.slug, decision(resubmitted), rmHead)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        const again = (await handoverService.approveQc(pending.slug, decision(resubmitted), qcHead)).handover;
        const approved = (await handoverService.approveRm(pending.slug, decision(again), rmHead)).handover;
        expect(approved.status).toBe("APPROVED");
        expect(approved.approvals?.filter((row) => row.effective).map((row) => [row.stage, row.revision])).toEqual([["QC", 2], ["RM", 2]]);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", period)).toBe(before);
    });

    test("revising an APPROVED document returns it to DRAFT and the old approvals stop counting", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const pending = await submitted(lot, 5);
        const qcApproved = (await handoverService.approveQc(pending.slug, decision(pending), qcHead)).handover;
        const approved = (await handoverService.approveRm(pending.slug, decision(qcApproved), rmHead)).handover;
        const revised = (await handoverService.revise(pending.slug, {
            expected_version: approved.version, idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.lotSlug, expected_lot_version: (await lotState(lot.lotSlug)).version, qty: 6 }],
        }, maker)).handover;
        expect(revised).toMatchObject({ status: "DRAFT", revision: 2 });
        expect(revised.approvals?.map((row) => row.effective)).toEqual([false, false]);
        expect(await prisma.qCApproval.count({ where: { handover: { slug: pending.slug } } })).toBe(2);
    });
});
