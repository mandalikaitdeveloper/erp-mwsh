import type { ResponsePurchaseOrderApprovalProgressDTO } from "@erp/shared/purchase/approval/approval.schema";
import { prisma } from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import { assertPurchaseOrderPermission } from "../../internal/purchase-order.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import { recommendationUnitLabel } from "../recommendation-approval/recommendation-approval.label.shared.js";

// Approval progress read (transaction-control BR7, BR8, D10; api.md → Approval progress). Nothing is stored: every step comes from
// a row that exists already. The read sends a fixed number of statements, whatever the number of lines (D09).

type Step = ResponsePurchaseOrderApprovalProgressDTO["steps"][number];

const LABEL = {
    PPIC_SIGNATURE: "Tanda tangan PPIC",
    MANAGER_SC_SIGNATURE: "Tanda tangan Manager SC",
    SUBMIT: "Diajukan",
    PO_APPROVAL_DOCUMENT: "Persetujuan PO + dokumen",
    ORDERED: "Ordered",
} as const;

const step = (key: Step["key"], status: Step["status"], rest: Partial<Pick<Step, "group" | "actor_name" | "at" | "detail">> = {}): Step => ({
    key, group: rest.group ?? null, label: LABEL[key], status, actor_name: rest.actor_name ?? null, at: rest.at ?? null, detail: rest.detail ?? null,
});

type SignOffRead = { signer_name: string; signed_at: Date };
type UnitRead = {
    id: string; seq: bigint; scope: "RM_GROUP" | "PRODEV" | "DISCONTINUE"; planning_group: "FFO" | "FP_IMPORT" | "FP_LOCAL" | "TESTER" | null;
    prodev_projection_id: string | null; month: number; year: number; signer_name: string; signed_at: Date; maker_sign_off: SignOffRead | null;
};

const unitKey = (unit: UnitRead): string => `${unit.scope}:${unit.planning_group ?? unit.prodev_projection_id ?? ""}:${unit.year}-${String(unit.month).padStart(2, "0")}`;

/**
 * The two signature steps of each source unit of the PO. An allocation names the APPROVER row of its unit and that row names the
 * MAKER row (BR12). Rows that a revise ended stay: they are history, not the current stage. A unit that was approved again keeps its
 * latest APPROVER row (the greatest `seq`).
 */
async function signatureSteps(poId: string): Promise<Step[]> {
    const allocations = await prisma.pOWorkOrderAllocation.findMany({
        where: { po_item: { po_id: poId }, recommendation_sign_off_id: { not: null } },
        select: {
            recommendation_sign_off: {
                select: {
                    id: true, seq: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true, signer_name: true, signed_at: true,
                    maker_sign_off: { select: { signer_name: true, signed_at: true } },
                },
            },
        },
    });
    const byUnit = new Map<string, UnitRead>();
    for (const allocation of allocations) {
        const row = allocation.recommendation_sign_off;
        if (row === null) continue;
        const known = byUnit.get(unitKey(row));
        if (known === undefined || row.seq > known.seq) byUnit.set(unitKey(row), row);
    }
    if (byUnit.size === 0) return [];
    const projectionNames = await loadProdevProjectionLabels(prisma, [...byUnit.values()].flatMap((unit) => (unit.prodev_projection_id === null ? [] : [unit.prodev_projection_id])));
    const entries = [...byUnit.values()].map((unit) => ({
        unit,
        label: recommendationUnitLabel({
            scope: unit.scope, group: unit.planning_group, projectionName: projectionNames.get(unit.prodev_projection_id ?? "")?.name ?? null, month: unit.month, year: unit.year,
        }, "NAME"),
    }));
    entries.sort((left, right) => left.label.localeCompare(right.label) || unitKey(left.unit).localeCompare(unitKey(right.unit)));
    return entries.flatMap(({ unit, label }) => [
        unit.maker_sign_off === null
            ? step("PPIC_SIGNATURE", "PENDING", { group: "RECOMMENDATION_APPROVAL", detail: label })
            : step("PPIC_SIGNATURE", "DONE", { group: "RECOMMENDATION_APPROVAL", detail: label, actor_name: unit.maker_sign_off.signer_name, at: unit.maker_sign_off.signed_at }),
        step("MANAGER_SC_SIGNATURE", "DONE", { group: "RECOMMENDATION_APPROVAL", detail: label, actor_name: unit.signer_name, at: unit.signed_at }),
    ]);
}

/** The steps of one PO, in the order of the table of api.md. The category of the PO decides the read key (S05, AB4). */
export async function readApprovalProgress(slug: string, actor: RequestUser): Promise<ResponsePurchaseOrderApprovalProgressDTO> {
    const po = await prisma.purchaseOrder.findUnique({
        where: { slug },
        select: {
            id: true, status: true, ordered_by: true, ordered_at: true, split_from_po_id: true,
            supplier: { select: { source: true, is_fragrance: true } },
            approvals: {
                orderBy: { submission_no: "desc" }, take: 1,
                select: { decision: true, submitted_by: true, submitted_at: true, decided_by: true, decided_at: true },
            },
            signed_documents: { where: { revision_no: 0 }, orderBy: { uploaded_at: "asc" }, take: 1, select: { original_name: true } },
        },
    });
    if (!po) throw new NotFoundError("PO tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");

    const [signatures, splitRow] = await Promise.all([
        signatureSteps(po.id),
        // PO B has no submit row of its own: its SPLIT_CREATED change row is its Submit.
        po.split_from_po_id === null
            ? Promise.resolve(null)
            : prisma.purchaseOrderChange.findFirst({ where: { po_id: po.id, type: "SPLIT_CREATED" }, orderBy: { created_at: "asc" }, select: { created_by: true, created_at: true } }),
    ]);
    const approval = po.approvals[0] ?? null;
    const document = po.signed_documents[0] ?? null;
    const ordered = po.ordered_at !== null;

    const emails = [...new Set([approval?.submitted_by, approval?.decided_by, po.ordered_by, splitRow?.created_by].flatMap((email) => (email ? [email] : [])))];
    const accounts = emails.length === 0 ? [] : await prisma.account.findMany({
        where: { email: { in: emails } },
        select: { email: true, user: { select: { first_name: true, last_name: true } } },
    });
    const nameByEmail = new Map(accounts.flatMap((account) => (account.user ? [[account.email, `${account.user.first_name} ${account.user.last_name ?? ""}`.trim()] as const] : [])));
    // An account without a profile still names its actor by the email that the log holds.
    const nameOf = (email: string | null | undefined): string | null => (email ? nameByEmail.get(email) ?? email : null);

    const submit: Step = splitRow !== null
        ? step("SUBMIT", "DONE", { actor_name: nameOf(splitRow.created_by), at: splitRow.created_at })
        : approval !== null
            ? step("SUBMIT", "DONE", { actor_name: nameOf(approval.submitted_by), at: approval.submitted_at })
            // A PO that was Ordered before the release can have no submit row at all (BR8).
            : step("SUBMIT", ordered ? "SKIPPED" : "PENDING");

    let approve: Step;
    if (approval?.decision === "APPROVED" && document !== null) {
        approve = step("PO_APPROVAL_DOCUMENT", "DONE", { actor_name: nameOf(approval.decided_by ?? approval.submitted_by), at: approval.decided_at ?? approval.submitted_at, detail: document.original_name });
    } else if (ordered) {
        // BR8: the approve of a PO that was Ordered before the release carries no document and is no blocker.
        approve = step("PO_APPROVAL_DOCUMENT", "SKIPPED");
    } else if (po.status === "PENDING_APPROVAL") {
        approve = step("PO_APPROVAL_DOCUMENT", "WAITING");
    } else {
        approve = step("PO_APPROVAL_DOCUMENT", "PENDING");
    }

    const orderedStep = ordered ? step("ORDERED", "DONE", { actor_name: nameOf(po.ordered_by), at: po.ordered_at }) : step("ORDERED", "PENDING");
    return { steps: [...signatures, submit, approve, orderedStep] };
}
