import prisma from "../../../../config/prisma.js";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setRecommendationStage } from "../../../fixtures/recommendation-units.js";
import { createFlowWorkOrder, insertSignOffRow } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { createCandidateItem, createPoLine } from "../../../fixtures/legacy-move.fixture.js";
import { refOf } from "./recommendation-approval.fixtures.js";

// T45 (be-return-revise): the fixtures of the draft adjustment suites. A revised unit holds WOs at their NEW approved quantity, and each
// WO has draft allocations (one Draft PO per line) from before the revise. The unit is WAITING_APPROVAL again with a new MAKER row,
// and the SIGNED entry matches it. Test code only.

export type DraftLineSpec = {
    /** Unique among the lines of one test; it makes the PO and the line slug. */
    key: string;
    /** The allocated quantity (item unit). */
    qty: number;
    /** The creation time of the line: the cut order reads it (newest first). */
    createdAt: string;
    /** The frozen line-unit ratio `[n, d]`: item = line × n ÷ d. Default 1:1. */
    ratio?: [number, number];
};

export type WorkOrderSpec = {
    key: string;
    /** The approved (revised) quantity of the WO. */
    approved: number;
    /** The Priority of the WO now; the allocations keep `NON_PRIORITY` (the snapshot of the first approve). */
    priority?: "PRIORITY" | "NON_PRIORITY";
    drafts: DraftLineSpec[];
};

export type SeededRevisedUnit = {
    entry: RecommendationApproveEntryDTO;
    workOrders: Array<{
        id: number;
        itemId: string;
        lines: Array<{ key: string; poId: string; poSlug: string; lineId: string; lineSlug: string; allocationId: string }>;
    }>;
};

/** A revised unit (REVISION_REQUIRED stage fixture, then a new MAKER row) with the WOs and the draft allocations of `specs`. */
export async function seedRevisedUnit(unit: SignOffUnit, supplierId: number, specs: readonly WorkOrderSpec[], options: { createdBy?: string } = {}): Promise<SeededRevisedUnit> {
    const made: SeededRevisedUnit["workOrders"] = [];
    const allocations: Array<{ workOrderId: number; poItemId: string; allocatedQty: number }> = [];
    const lineOf = new Map<string, { workOrderId: number; spec: DraftLineSpec }>();
    for (const spec of specs) {
        const item = await createCandidateItem(spec.key, supplierId);
        const itemType = (await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { type: true } })).type;
        const wo = await createFlowWorkOrder({ itemId: item.id, quantity: spec.approved, month: unit.month, year: unit.year, status: "APPROVED", itemType });
        if (spec.priority) await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { priority: spec.priority } });
        const lines: SeededRevisedUnit["workOrders"][number]["lines"] = [];
        for (const draft of spec.drafts) {
            const { po, item: line } = await createPoLine({ key: draft.key, supplierId, currency: "IDR", itemId: item.id, allocations: [], orderedQty: draft.qty });
            await prisma.purchaseOrderItem.update({
                where: { id: line.id },
                data: { created_at: new Date(draft.createdAt), ...(draft.ratio ? { item_unit_ratio_n: draft.ratio[0], item_unit_ratio_d: draft.ratio[1] } : {}) },
            });
            if (options.createdBy) await prisma.purchaseOrder.update({ where: { id: po.id }, data: { created_by: options.createdBy } });
            allocations.push({ workOrderId: wo.id, poItemId: line.id, allocatedQty: draft.qty });
            lineOf.set(line.id, { workOrderId: wo.id, spec: draft });
            lines.push({ key: draft.key, poId: po.id, poSlug: po.slug, lineId: line.id, lineSlug: line.slug, allocationId: "" });
        }
        made.push({ id: wo.id, itemId: item.id, lines });
    }
    await setRecommendationStage(unit, "REVISION_REQUIRED", { allocations });
    // The revise sets every WO of the unit back to DRAFT, also a returned WO that has no allocation (the stage fixture reaches only the others).
    await prisma.rMWorkOrder.updateMany({
        where: { id: { in: made.map((wo) => wo.id) }, status: "APPROVED" },
        data: { status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null },
    });
    // The allocation keeps the Priority of the first approve; the WO may carry another one now (AC23).
    await prisma.pOWorkOrderAllocation.updateMany({ where: { work_order_id: { in: made.map((wo) => wo.id) } }, data: { work_order_priority: "NON_PRIORITY" } });
    for (const wo of made) {
        for (const line of wo.lines) {
            const row = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item_id: line.lineId, work_order_id: wo.id }, select: { id: true } });
            line.allocationId = row.id;
        }
    }
    const fingerprint = (await loadUnitContent(prisma, unit)).fingerprint;
    const maker = await insertSignOffRow(unit, { role: "MAKER", fingerprint });
    return { entry: { mode: "SIGNED", unit: refOf(unit), fingerprint, maker_sign_off_id: maker.id }, workOrders: made };
}

/** The allocation rows of one WO, oldest line first. */
export const allocationsOf = (workOrderId: number) => prisma.pOWorkOrderAllocation.findMany({
    where: { work_order_id: workOrderId }, orderBy: [{ po_item: { created_at: "asc" } }, { id: "asc" }],
    include: { po_item: { select: { slug: true, ordered_qty: true, unit_price: true, po: { select: { slug: true, version: true } } } } },
});

/** The active APPROVER row of the unit after the approve. */
export const activeApproverOf = (unit: SignOffUnit) => prisma.recommendationSignOff.findFirstOrThrow({
    where: { scope: unit.scope, month: unit.month, year: unit.year, role: "APPROVER", ended_at: null },
});
