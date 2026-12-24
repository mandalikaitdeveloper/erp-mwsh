import prisma from "../../../../../config/prisma.js";
import {
    ResponseRecommendationApprovePreviewSchema,
    type RequestRecommendationApprovePreviewDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { computeRecommendationStatesSnapshot } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadProdevProjectionLabels } from "../../internal/prodev-projection.shared.js";
import {
    assertBatchWorkOrderBound, classifyEntries, toSignOffUnit, type ClassifiedEntry,
} from "./recommendation-approval.classify.shared.js";
import { countDraftPos, minBuyNotesOf, type PlanLine } from "./recommendation-approval.plan.shared.js";

const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
const GROUP_LABEL: Record<RmPlanningGroupDTO, string> = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" };

const periodLabel = (unit: SignOffUnit): string => `${MONTHS[unit.month - 1]} ${unit.year}`;

/** The name of a unit for the dialog: the group, the Projection name, or Discontinue, and the period. */
const unitLabelOf = (unit: SignOffUnit, prodevNames: ReadonlyMap<string, string>): string => {
    if (unit.scope === "RM_GROUP") return `${GROUP_LABEL[unit.group]} ${periodLabel(unit)}`;
    if (unit.scope === "PRODEV") return `Prodev ${prodevNames.get(unit.projectionId) ?? "Projection"} ${periodLabel(unit)}`;
    return `Discontinue ${periodLabel(unit)}`;
};

type PreviewSkip = ResponseRecommendationApprovePreviewDTO["skipped"][number];

const skipOf = (item: ClassifiedEntry, label: string): PreviewSkip | null => {
    const { outcome } = item;
    if (outcome.type !== "SKIPPED") return null;
    const base = { unit: item.entry.unit, label, current_stage: outcome.currentStage };
    const [first, ...rest] = outcome.rows;
    // SUPPLIER_MISSING always carries at least one item row (the contract requires it); a refusal without rows cannot occur.
    if (outcome.cause === "SUPPLIER_MISSING") return first ? { ...base, cause: "SUPPLIER_MISSING", rows: [first, ...rest] } : null;
    return { ...base, cause: outcome.cause, ...(outcome.rows.length > 0 ? { rows: outcome.rows } : {}) };
};

/**
 * The read-only plan of an approve (api.md → `POST preview`, flow.md → Approve algorithm). It reads without locks and writes
 * nothing: the state comes from the snapshot wrapper, the classification is the code of the approve, and the Draft PO counts
 * come from the grouping plan for both groupings. The approve decides again under its locks, the 2000-WO bound included.
 */
export const previewApproval = async (body: RequestRecommendationApprovePreviewDTO): Promise<ResponseRecommendationApprovePreviewDTO> => {
    const units = body.units.map((entry) => toSignOffUnit(entry.unit));
    const states = await computeRecommendationStatesSnapshot(prisma, units);
    assertBatchWorkOrderBound(body.units, states);
    const classified = await classifyEntries(prisma, body.units, states);

    const skippedUnits = classified.filter((item) => item.outcome.type === "SKIPPED");
    const projectionIds = skippedUnits.flatMap((item) => (item.unit.scope === "PRODEV" ? [item.unit.projectionId] : []));
    const prodevNames = new Map([...await loadProdevProjectionLabels(prisma, projectionIds)].map(([id, label]) => [id, label.name]));
    const skipped = classified.flatMap((item) => { const skip = skipOf(item, unitLabelOf(item.unit, prodevNames)); return skip ? [skip] : []; });

    const lines: PlanLine[] = classified.flatMap((item) => (item.outcome.type === "SIGNED" ? item.outcome.lines : []));
    const counts = countDraftPos(lines);
    const passing = classified.filter((item) => item.outcome.type !== "SKIPPED");
    return ResponseRecommendationApprovePreviewSchema.parse({
        unit_count: passing.length,
        work_order_count: classified.reduce((sum, item) => sum + (item.outcome.type === "SIGNED" ? item.outcome.workOrderCount : 0), 0),
        merge_po_count: counts.merge,
        separate_po_count: counts.separate,
        grouping_required: counts.merge !== counts.separate,
        empty_unit_count: classified.filter((item) => item.outcome.type === "EMPTY").length,
        skipped,
        min_buy_notes: minBuyNotesOf(lines),
    });
};
