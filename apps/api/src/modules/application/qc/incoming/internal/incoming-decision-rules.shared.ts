import type { Prisma } from "@prisma/client";
import { activeDecisions, decisionsBeforeRecheck, findQualityCheckIssues, findSampleDecision, type DecisionLot, type LotDecision, type QualityCheckEntry } from "@erp/shared/qc/incoming/decision-calculation";
import { rechecksLeft } from "@erp/shared/qc/incoming/final-decision-calculation";
import { ValidationError } from "../../../../../lib/errors.js";
import { itemQtyOfLine } from "../../internal/direct-stock.shared.js";
import { recheckLimit, samplingPlanChanged, stateInvalid, toQty, type LockedItemLot, type QCClient } from "../../internal/qc.shared.js";
import { readLotLines } from "../../internal/lot-unit.shared.js";
import { computeSamplingPlan } from "../../internal/sampling-plan.calc.utils.js";
import { samplingStandardInclude, toSamplingPlanStandard } from "../../internal/sampling-standard.shared.js";
import { planInput, type ActiveStandard } from "./incoming-decision-view.shared.js";

// The rules of a quality decision that need the locked lot (lot-inspection data.md -> Calculation rules). The formulas are in
// @erp/shared decision-calculation; this file reads their input and turns their result into an answer.

const decisionInclude = { defects: { select: { source: true, defect_qty: true } }, sampling_plan: true } satisfies Prisma.QCDecisionInclude;
type DecisionRow = Prisma.QCDecisionGetPayload<{ include: typeof decisionInclude }>;

/**
 * The active decisions of a lot from the oldest to the newest, and the one with its cacat sampel (BR44). `decisions` leaves out each
 * check that a later one replaced; `rows` holds them too (final-decision BR12, BR34).
 */
export type DecisionHistory = { rows: DecisionRow[]; decisions: Array<LotDecision & { row: DecisionRow }>; sample: DecisionRow | undefined };

export async function loadDecisionHistory(tx: QCClient, lotId: string): Promise<DecisionHistory> {
    const rows = await tx.qCDecision.findMany({
        where: { lot_id: lotId, corrections: { none: {} } },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: decisionInclude,
    });
    const decisions = activeDecisions(rows).map((row) => ({
        row,
        result: row.result,
        good_qty: toQty(row.good_qty),
        reject_qty: toQty(row.reject_qty),
        sample_defect_qty: row.defect_qty === null ? null : toQty(row.defect_qty),
        uses_earlier_sample: row.sample_decision_id !== null,
        recommendation: row.recommendation,
        defects: row.defects.map((defect) => ({ source: defect.source, defect_qty: toQty(defect.defect_qty) })),
    }));
    return { rows, decisions, sample: findSampleDecision(decisions)?.row };
}

/** The history that a new check of a held lot starts from, or undefined when the lot has no HOLD that it can replace (final-decision BR34). */
export function historyBeforeRecheck({ rows, decisions }: DecisionHistory): DecisionHistory | undefined {
    const before = decisionsBeforeRecheck(decisions);
    return before ? { rows, decisions: before, sample: findSampleDecision(before)?.row } : undefined;
}

/**
 * The step of the lot accepts this check (final-decision BR12, BR13, BR34, AB3). `starts`: the check takes a new sample. An open HOLD
 * also takes a Release or the rejection of the lot without one. The caller holds the lock of the lot.
 */
export function assertCheckAllowed(lot: LockedItemLot, history: DecisionHistory, result: QualityCheckEntry["result"], starts: boolean): void {
    if (lot.hold_qty.lte(0)) throw stateInvalid(`Lot ${lot.lot_code} tidak punya jumlah yang belum diputuskan`);
    // BR28: the rejection of a lot moves its stock, so the quantity must be known first.
    if (result === "REJECT_LOT" && lot.counted_at === null) throw stateInvalid(`Selesaikan cek kuantitas lot ${lot.lot_code} dulu, lalu tolak seluruh lot`);
    const newest = history.decisions.at(-1)?.row;
    if (newest?.result === "RELEASED") throw stateInvalid(`Lot ${lot.lot_code} sudah di-release dan menunggu keputusan akhir`);
    if (newest?.result === "HOLD") {
        if (!starts && (result === "HOLD" || result === "RECHECK")) throw stateInvalid(`Lot ${lot.lot_code} sudah HOLD. Mulai cek baru dari Tindak Lanjut Hold`);
    } else if (result === "REJECT_LOT") throw stateInvalid(`Seluruh lot ${lot.lot_code} hanya bisa ditolak sesudah HOLD`);
    if (result === "RECHECK" && rechecksLeft(history.rows.map((row) => ({ result: row.result, reversed: false }))) === 0) throw recheckLimit(lot.lot_code);
}

/**
 * final-decision BR43, I16: the final decision and the rejection of the whole lot need the supplier batch of the lot. The caller
 * holds the lock of the lot and has checked the replay, so the answer is a sure refusal. Only "Ubah Terima Fisik" sets the batch.
 */
export function assertLotBatch(lot: Pick<LockedItemLot, "lot_code" | "supplier_batch">): void {
    if (lot.supplier_batch !== null) return;
    throw new ValidationError(
        `Batch supplier belum diisi: isi batch supplier ${lot.lot_code} lewat Ubah Terima Fisik sebelum keputusan akhir.`, undefined, 422, "QC_SUPPLIER_BATCH_REQUIRED",
    );
}

/** What the calculation rules read from the locked lot. */
export const toDecisionLot = (lot: LockedItemLot, history: DecisionHistory, plan: DecisionPlanRow | null): DecisionLot =>
    ({ lot_qty: toQty(lot.accepted_qty), undecided_qty: toQty(lot.hold_qty), decisions: history.decisions, plan });

/** The plan of a decision: what the rules read, and the row that it stores. Null for a lot without a plan (BR42). */
export type DecisionPlanRow = Omit<Prisma.QCDecisionSamplingPlanCreateManyInput, "decision_id">;
export type PlannedDecision = { active: ActiveStandard; row: DecisionPlanRow | null };
export type PlanChoice = { sampling_plan_key?: string | undefined; sampling_standard_slug?: string | undefined; sampling_reason?: string | undefined };

/**
 * The plan of a decision of a locked lot (sampling-standard-simplify BR12, flow.md -> Locks). The table lock in SHARE mode waits
 * for a standard write in progress and keeps the next one out until the commit. The reads run after it, so a default move, an
 * archive, or a unit change that committed while the request waited counts. A later decision keeps the plan of the first one.
 */
export async function planDecision(tx: QCClient, lot: LockedItemLot, history: DecisionHistory, choice: PlanChoice): Promise<PlannedDecision> {
    await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE MODE`;
    const chosenSlug = choice.sampling_standard_slug;
    const versions = await tx.qCSamplingStandard.findMany({
        where: chosenSlug === undefined ? { is_default: true } : { OR: [{ is_default: true }, { slug: chosenSlug, status: "PUBLISHED" }] },
        include: samplingStandardInclude,
    });
    const withStandard = (row: (typeof versions)[number] | undefined): ActiveStandard => (row ? { id: row.id, standard: toSamplingPlanStandard(row) } : null);
    const active = withStandard(versions.find((row) => row.is_default));

    if (history.sample) {
        // BR44: the cacat sampel and the plan come from the first decision, so a request that names a plan read an older lot.
        if (choice.sampling_plan_key !== undefined || chosenSlug !== undefined) throw samplingPlanChanged();
        const { decision_id: _first, ...row } = history.sample.sampling_plan ?? { decision_id: null };
        return { active, row: history.sample.sampling_plan ? (row as DecisionPlanRow) : null };
    }

    const version = chosenSlug === undefined ? active : withStandard(versions.find((row) => row.slug === chosenSlug));
    // BR14, AC18, AC20: the chosen version is the draft, an archived version, or no version.
    if (chosenSlug !== undefined && !version) throw samplingPlanChanged();
    // BR16: the unit and the quantity of the plan come from the PO line (line unit, item unit, frozen factor) of the locked lot.
    const line = (await readLotLines(tx, [lot.id])).get(lot.id);
    if (!line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${lot.id} has no PO line`);
    const plan = computeSamplingPlan(planInput(line, lot, history.decisions.map(({ row }) => row)), version?.standard ?? null);
    // BR12, AC29: a lot without a plan carries no version.
    if (chosenSlug !== undefined && plan.state !== "APPLICABLE") throw samplingPlanChanged();
    if (choice.sampling_plan_key !== undefined && choice.sampling_plan_key !== plan.plan_key) throw samplingPlanChanged();
    if (plan.state !== "APPLICABLE" || !version) return { active, row: null };
    // S10, AB5: the stored plan is the server plan, never a value of the request. BR13: the reason stays only for a named
    // version other than the default (data.md -> chosen_reason). The request hash still holds it (L464).
    const isDefault = version.id === active?.id;
    return {
        active,
        row: {
            standard_id: version.id,
            was_default: isDefault,
            chosen_reason: chosenSlug === undefined || isDefault ? null : choice.sampling_reason ?? null,
            level: plan.level,
            lot_min: plan.lot_min,
            lot_max: plan.lot_max,
            lot_qty: plan.lot_qty,
            cell_sample_size: plan.cell_sample_size,
            cell_ac: plan.cell_ac,
            sample_size: plan.sample_size,
            ac: plan.ac,
            full_inspection_reason: plan.full_inspection,
        },
    };
}

/**
 * BR9, BR15 (design → Revision R2, replaces `assertFgWholeQuantities`): each quantity, in the PO line unit, must be a valid item-unit
 * quantity of the lot: whole for an FG item, at most 2 decimals for an RM item, else 422 QC_ITEM_UNIT_QTY_INVALID at its path.
 * Nothing is rounded. One statement reads the line; the check runs before any posting.
 */
export async function assertItemUnitQuantities(
    tx: QCClient, lot: Pick<LockedItemLot, "id">, checks: ReadonlyArray<{ quantity: Prisma.Decimal.Value; path: Array<string | number> }>,
): Promise<void> {
    if (checks.length === 0) return;
    const line = (await readLotLines(tx, [lot.id])).get(lot.id);
    if (!line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${lot.id} has no PO line`);
    for (const { quantity, path } of checks) itemQtyOfLine(line, quantity, path);
}

/** Refuses a check that breaks a rule of the lot (final-decision BR9-BR12). The paths name the fields of the decision item. */
export function assertCheckRules(entry: QualityCheckEntry, lot: DecisionLot): void {
    const issues = findQualityCheckIssues(entry, lot);
    if (issues.length > 0) {
        throw new ValidationError("Data cek kualitas tidak valid", issues.map(({ path, message }) => ({ path: ["decision_items", 0, ...path], message })), 422);
    }
}
