import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { AppError } from "../../../../lib/errors.js";
import * as sumsReader from "../../../../modules/application/purchase/internal/work-order-sums.shared.js";
import {
    approveRecommendation, approveRecommendationRequest, previewApproval,
} from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.service.js";
import { deleteSignOffRows } from "../../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../payment/payment.fixture.js";
import { createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { cleanupApproveFlow, waitingUnit } from "./recommendation-approval.fixtures.js";
import { activeApproverOf, allocationsOf, seedRevisedUnit } from "./recommendation-approval.draft-adjust.fixtures.js";

// bun run --cwd apps/api test ./src/test/purchase/po/recommendation-approval/recommendation-approval.draft-adjust.test.ts
// T45 (be-return-revise; transaction-control BR16, BR17, BR18, BR27; AC22 to AC26, AC37 adjust; flow.md → Draft adjustment at the approve).
// The approve of a revised unit adjusts the draft allocations of its WOs before the remainder step. The races are in
// `recommendation-approval.draft-adjust.races.test.ts`. Every unit sits in 2096, far from the other files.
const YEAR = 2096;
const MANAGER = { id: "wosg-t45-manager", email: "t45.manager@wosg.test" };
const PREFIX = "t45";
const CREATOR_EMAIL = `${PREFIX}-creator@test.local`;
const ADJUST_REASON = "Disesuaikan oleh revisi Rekomendasi";
const EARLY = "2027-01-05T00:00:00.000Z";
const LATE = "2027-01-08T00:00:00.000Z";

const cleanup = async () => {
    await cleanupRecipientAccounts(PREFIX);
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: { in: [YEAR, YEAR + 2] } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { actor_email: MANAGER.email } });
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:approve:" } } });
    await deleteSignOffRows({ signer_email: MANAGER.email });
    await cleanupApproveFlow();
};
beforeEach(cleanup);
afterAll(cleanup);

const approve = (entries: Parameters<typeof approveRecommendation>[0]["entries"]) => approveRecommendation({ entries, actor: MANAGER });
const qtys = async (workOrderId: number) => (await allocationsOf(workOrderId)).map((row) => `${row.po_item.slug}:${row.allocated_qty.toString()}`);

describe("AC22: a lower or a higher approved quantity cuts the newest draft line or raises the oldest", () => {
    test("120 cuts L5 from 50 to 20 and keeps L1 100; the line, the totals, and the version follow", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(1, YEAR);
        const seeded = await seedRevisedUnit(unit, supplier.id, [{ key: "AC22A", approved: 120, drafts: [{ key: "L1", qty: 100, createdAt: EARLY }, { key: "L5", qty: 50, createdAt: LATE }] }]);
        const [wo] = seeded.workOrders as [typeof seeded.workOrders[number]];
        const [l1, l5] = wo.lines as [typeof wo.lines[number], typeof wo.lines[number]];
        const versionBefore = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: l5.poId } })).version;

        const outcome = await approve([seeded.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", cause: null, draft_pos: [], adjusted_draft_pos: [{ po_slug: l5.poSlug }] });
        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 0 });
        expect(await qtys(wo.id)).toEqual([`${l1.lineSlug}:100`, `${l5.lineSlug}:20`]);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: l5.lineId } })).ordered_qty.toString()).toBe("20");
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: l1.lineId } })).ordered_qty.toString()).toBe("100");
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: l5.poId } })).version).toBe(versionBefore + 1);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: l1.poId } })).version).toBe(1);
        // BR17: the sum of the WO is the approved quantity; BR12 step 4: every allocation names the new APPROVER row.
        expect((await sumsReader.readWorkOrderSums(prisma, [wo.id])).get(wo.id)!.toString()).toBe("120");
        const approver = await activeApproverOf(unit);
        expect((await allocationsOf(wo.id)).every((row) => row.recommendation_sign_off_id === approver.id)).toBe(true);
    });

    test("180 raises L1 from 100 to 130 and keeps L5 50", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(2, YEAR), supplier.id, [{ key: "AC22B", approved: 180, drafts: [{ key: "L1", qty: 100, createdAt: EARLY }, { key: "L5", qty: 50, createdAt: LATE }] }]);
        const wo = seeded.workOrders[0]!;

        const outcome = await approve([seeded.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", draft_pos: [], adjusted_draft_pos: [{ po_slug: wo.lines[0]!.poSlug }] });
        expect(await qtys(wo.id)).toEqual([`${wo.lines[0]!.lineSlug}:130`, `${wo.lines[1]!.lineSlug}:50`]);
        expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: wo.lines[0]!.lineId } })).ordered_qty.toString()).toBe("130");
        expect((await sumsReader.readWorkOrderSums(prisma, [wo.id])).get(wo.id)!.toString()).toBe("180");
    });
});

describe("AC23: a Priority change updates the snapshot only", () => {
    test("the allocation shows PRIORITY, the unit price stays 5,000 (stored 10), and no draft is created", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(3, YEAR), supplier.id, [{ key: "AC23", approved: 50, priority: "PRIORITY", drafts: [{ key: "L2", qty: 50, createdAt: EARLY }] }]);
        const wo = seeded.workOrders[0]!;
        await prisma.purchaseOrderItem.update({ where: { id: wo.lines[0]!.lineId }, data: { unit_price: 5000 } });
        const posBefore = await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } });

        const outcome = await approve([seeded.entry]);

        expect(outcome).toMatchObject({ approved_count: 1, draft_po_count: 0 });
        const [row] = await allocationsOf(wo.id);
        expect(row).toMatchObject({ work_order_priority: "PRIORITY" });
        expect(row!.allocated_qty.toString()).toBe("50");
        expect(row!.po_item.unit_price.toString()).toBe("5000");
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(posBefore);
    });
});

describe("AC24: a returned WO, a line at 0, and an empty draft", () => {
    test("a returned WO revised to 90 gets one new Draft PO line of 90; the other WO of the unit keeps its draft", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(4, YEAR), supplier.id, [
            { key: "AC24A", approved: 90, drafts: [] },
            { key: "AC24B", approved: 40, drafts: [{ key: "L9", qty: 40, createdAt: EARLY }] },
        ]);
        const [returned, kept] = seeded.workOrders as [typeof seeded.workOrders[number], typeof seeded.workOrders[number]];

        const outcome = await approve([seeded.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED" });
        expect(outcome.results[0]).not.toHaveProperty("adjusted_draft_pos");
        expect(outcome.draft_po_count).toBe(1);
        expect((await allocationsOf(returned.id)).map((row) => row.allocated_qty.toString())).toEqual(["90"]);
        expect(await qtys(kept.id)).toEqual([`${kept.lines[0]!.lineSlug}:40`]);
    });

    test("a WO revised to 0 loses its line, the draft with another line stays, and the history row names the removed line", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(5, YEAR), supplier.id, [
            { key: "AC24C", approved: 100, drafts: [{ key: "LK", qty: 100, createdAt: EARLY }] },
            { key: "AC24D", approved: 0, drafts: [{ key: "LZ", qty: 30, createdAt: LATE }] },
        ]);
        const [keep, zero] = seeded.workOrders as [typeof seeded.workOrders[number], typeof seeded.workOrders[number]];
        // The two lines sit on one draft.
        await prisma.purchaseOrderItem.update({ where: { id: zero.lines[0]!.lineId }, data: { po_id: keep.lines[0]!.poId } });
        await prisma.purchaseOrder.delete({ where: { id: zero.lines[0]!.poId } });

        const outcome = await approve([seeded.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", adjusted_draft_pos: [{ po_slug: keep.lines[0]!.poSlug }] });
        expect(outcome.results[0]).not.toHaveProperty("deleted_draft_po_slugs");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: zero.id } })).toBe(0);
        expect(await prisma.purchaseOrderItem.count({ where: { id: zero.lines[0]!.lineId } })).toBe(0);
        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: keep.lines[0]!.poId, type: "DRAFT_ADJUSTED" } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.after).toMatchObject({ removed_lines: [zero.lines[0]!.lineSlug] });
    });

    test("a draft that loses its last line is removed through the ADJUST mode with the audit, the event, and its slug in the result", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(6, YEAR), supplier.id, [
            { key: "AC24E", approved: 100, drafts: [{ key: "LK", qty: 100, createdAt: EARLY }] },
            { key: "AC24F", approved: 0, drafts: [{ key: "LZ", qty: 30, createdAt: LATE }] },
        ]);
        const [, zero] = seeded.workOrders as [typeof seeded.workOrders[number], typeof seeded.workOrders[number]];
        const slug = zero.lines[0]!.poSlug;

        const outcome = await approve([seeded.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "APPROVED", deleted_draft_po_slugs: [slug] });
        expect(await prisma.purchaseOrder.count({ where: { slug } })).toBe(0);
        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: slug } });
        expect(audit.reason).toBe(ADJUST_REASON);
        const approver = await activeApproverOf(discontinueUnit(6, YEAR));
        const event = await prisma.recommendationUnitEvent.findFirstOrThrow({ where: { po_slug: slug, event_type: "DRAFT_PO_DELETED" } });
        expect(event).toMatchObject({ note: ADJUST_REASON, sign_off_id: approver.id });
    });

    test("the BR15 blocker ends: the allocation of the unit names the new APPROVER row", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const unit = discontinueUnit(7, YEAR);
        const seeded = await seedRevisedUnit(unit, supplier.id, [{ key: "AC24G", approved: 60, drafts: [{ key: "L3", qty: 60, createdAt: EARLY }] }]);
        const old = (await allocationsOf(seeded.workOrders[0]!.id))[0]!.recommendation_sign_off_id;

        await approve([seeded.entry]);

        const [row] = await allocationsOf(seeded.workOrders[0]!.id);
        const approver = await activeApproverOf(unit);
        expect(old).not.toBe(approver.id);
        expect(row!.recommendation_sign_off_id).toBe(approver.id);
    });
});

describe("a change that does not convert exactly", () => {
    const seedNotExact = async (month: number) => {
        const supplier = await createSupplier("a", "LOCAL");
        // The line unit is 3 item units: item 150 is line 50. A cut of 5 item units is 1.666… line units.
        const seeded = await seedRevisedUnit(discontinueUnit(month, YEAR), supplier.id, [{ key: `NE${month}`, approved: 145, drafts: [{ key: `LN${month}`, qty: 150, createdAt: EARLY, ratio: [3, 1] }] }]);
        await prisma.purchaseOrderItem.update({ where: { id: seeded.workOrders[0]!.lines[0]!.lineId }, data: { ordered_qty: 50 } });
        return { supplier, seeded };
    };

    test("the unit is SKIPPED with DRAFT_ADJUSTMENT_NOT_EXACT, nothing of it is written, and the other unit of the request applies", async () => {
        const { supplier, seeded } = await seedNotExact(8);
        const other = await waitingUnit(discontinueUnit(9, YEAR), [{ suffix: "NE9", quantity: 20, supplierId: supplier.id }]);

        const outcome = await approve([seeded.entry, other.entry]);

        expect(outcome.results[0]).toMatchObject({ result: "SKIPPED", cause: "DRAFT_ADJUSTMENT_NOT_EXACT" });
        expect(outcome.results[1]).toMatchObject({ result: "APPROVED" });
        expect(outcome).toMatchObject({ approved_count: 1, skipped_count: 1 });
        expect(await qtys(seeded.workOrders[0]!.id)).toEqual([`${seeded.workOrders[0]!.lines[0]!.lineSlug}:150`]);
        expect(await prisma.recommendationSignOff.count({ where: { scope: "DISCONTINUE", month: 8, year: YEAR, role: "APPROVER", ended_at: null } })).toBe(0);
    });

    test("the preview skips it with the same cause", async () => {
        const { seeded } = await seedNotExact(10);

        const preview = await previewApproval({ units: [seeded.entry] });

        expect(preview.skipped).toHaveLength(1);
        expect(preview.skipped[0]).toMatchObject({ cause: "DRAFT_ADJUSTMENT_NOT_EXACT" });
        expect(preview.unit_count).toBe(0);
    });
});

describe("AC26 and BR18: the history row, the unit event, and the bells", () => {
    test("the draft of L5 has a DRAFT_ADJUSTED row 50 → 20 from RECOMMENDATION_REVISION, one DRAFT_PO_ADJUSTED event, and bells for the creator and the order holders only", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const creator = await seedRecipientAccount(PREFIX, "creator", ["purchase:po:local:read"]);
        const holder = await seedRecipientAccount(PREFIX, "holder", ["purchase:po:local:order"]);
        const other = await seedRecipientAccount(PREFIX, "other", ["purchase:po:import:order"]);
        const unit = discontinueUnit(11, YEAR);
        const seeded = await seedRevisedUnit(unit, supplier.id, [{ key: "AC26", approved: 120, drafts: [{ key: "L1", qty: 100, createdAt: EARLY }, { key: "L5", qty: 50, createdAt: LATE }] }], { createdBy: creator.email });
        const [l1, l5] = seeded.workOrders[0]!.lines as [typeof seeded.workOrders[number]["lines"][number], typeof seeded.workOrders[number]["lines"][number]];

        await approve([seeded.entry]);

        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: l5.poId, type: "DRAFT_ADJUSTED" } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ po_item_id: null, created_by: MANAGER.email });
        expect(rows[0]!.reason).toStartWith("Revisi Recommendation");
        expect(rows[0]!.before).toMatchObject({ lines: { [l5.lineSlug]: { ordered_qty: "50.00" } } });
        expect(rows[0]!.after).toMatchObject({ source: "RECOMMENDATION_REVISION", lines: { [l5.lineSlug]: { ordered_qty: "20.00" } }, removed_lines: [] });
        // The draft of L1 did not change: no history row.
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: l1.poId, type: "DRAFT_ADJUSTED" } })).toBe(0);
        const approver = await activeApproverOf(unit);
        const events = await prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_ADJUSTED", year: YEAR, month: 11 } });
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ po_slug: l5.poSlug, sign_off_id: approver.id, note: "Disesuaikan: 1 baris" });
        const bells = await prisma.notification.findMany({ where: { unit_event_id: events[0]!.id } });
        expect(bells.map((bell) => bell.account_id).sort()).toEqual([creator.id, holder.id].sort());
        expect(bells.every((bell) => bell.type === "DRAFT_PO_ADJUSTED" && bell.po_id === null && bell.category === "LOCAL")).toBe(true);
        expect(bells.some((bell) => bell.account_id === other.id)).toBe(false);
    });
});

describe("AC25, AC37: a replay writes nothing, and the defect guard", () => {
    const body = (entries: Parameters<typeof approveRecommendation>[0]["entries"], key: string) => ({ idempotency_key: key, units: [...entries] });

    test("the same approve twice with one key leaves one line of 50 and one history row, and the replay is flagged", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(12, YEAR), supplier.id, [{ key: "AC25", approved: 50, drafts: [{ key: "L2", qty: 80, createdAt: EARLY }] }]);
        const wo = seeded.workOrders[0]!;
        const key = crypto.randomUUID();

        const first = await approveRecommendationRequest({ body: body([seeded.entry], key), actor: MANAGER });
        const second = await approveRecommendationRequest({ body: body([seeded.entry], key), actor: MANAGER });

        expect([first.data.replayed, second.data.replayed]).toEqual([false, true]);
        expect(await qtys(wo.id)).toEqual([`${wo.lines[0]!.lineSlug}:50`]);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: wo.lines[0]!.poId, type: "DRAFT_ADJUSTED" } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_ADJUSTED", year: YEAR, month: 12 } })).toBe(1);
    });

    test("a sum above the approved quantity after the adjustment gives 409 RECOMMENDATION_WO_ALLOCATION_EXCEEDED and writes nothing", async () => {
        const supplier = await createSupplier("a", "LOCAL");
        const seeded = await seedRevisedUnit(discontinueUnit(1, YEAR + 2), supplier.id, [{ key: "GUARD", approved: 40, drafts: [{ key: "LG", qty: 60, createdAt: EARLY }] }]);
        const wo = seeded.workOrders[0]!;
        const real = sumsReader.readWorkOrderSums;
        // The sum reader answers one unit too many: the defect that the guard after the writes must catch.
        const spy = spyOn(sumsReader, "readWorkOrderSums").mockImplementation(async (...args) => {
            const sums = await real(...args);
            return new Map([...sums].map(([id, total]) => [id, total.plus(1)]));
        });
        try {
            const error = await approve([seeded.entry]).catch((caught: unknown) => caught);
            expect(error).toBeInstanceOf(AppError);
            expect([(error as AppError).statusCode, (error as AppError).code]).toEqual([409, "RECOMMENDATION_WO_ALLOCATION_EXCEEDED"]);
        } finally {
            spy.mockRestore();
        }
        expect(await qtys(wo.id)).toEqual([`${wo.lines[0]!.lineSlug}:60`]);
    });
});
