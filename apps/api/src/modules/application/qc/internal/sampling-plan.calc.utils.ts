// Sampling plan of one lot (docs/modules/qc/sampling-standard/api.md → Sampling plan, Plan key; BR7–BR13; changed by
// docs/modules/qc/sampling-standard-simplify/api.md → Plan key). Pure (A09, P1): no database, no clock, no environment.
// The service reads the default version (BR11) or a chosen PUBLISHED version (BR12) and the lot, and decides row 1 of
// the state table (a lot without HOLD quantity). This file covers rows 2 to 6.
import { createHash } from "node:crypto";
import type { QCFullInspectionReasonDTO, QCInspectionLevelDTO } from "@erp/shared/enums";
import {
    QC_SAMPLING_PLAN_MAX_LOT_QTY,
    type QCSamplingPlanApplicableDTO,
    type QCSamplingPlanLiveDTO,
    type QCSamplingPlanPurposeDTO,
    type QCSamplingPlanReasonDTO,
} from "@erp/shared/qc/incoming/incoming.schema";

export type SamplingPlanCell = { level: QCInspectionLevelDTO; sample_size: number; ac: number };
/** One lot range; `lot_max` null is the open last range. */
export type SamplingPlanRange = { lot_min: number; lot_max: number | null; cells: readonly SamplingPlanCell[] };

/** The version of the plan with its matrix. The document code and the revision stay for display only. */
export type SamplingPlanStandard = {
    slug: string;
    version_number: number;
    document_code: string;
    revision: string;
    /**
     * The name and the default mark name the version in the plan and its key (sampling-standard-simplify api.md →
     * Plan key). The service always passes both (`toSamplingPlanStandard`); a version built by hand without them,
     * such as the approved golden set (src/test/golden/sampling-plan.golden.test.ts), gives a plan without them.
     */
    name?: string;
    is_default?: boolean;
    /** The mark "Default Uji Khusus" (special-test BR6). Only a special plan shows it and its key reads it (N5). */
    is_special_default?: boolean;
    default_level: QCInspectionLevelDTO;
    full_inspection_limit: number;
    ranges: readonly SamplingPlanRange[];
};

/** One lot with HOLD quantity. */
export type SamplingPlanLot = {
    /** The effective unit: the unit snapshot of the Incoming item, else the RM unit name; null when there is none. */
    unit: string | null;
    /** Decimal text of the lot quantity: `accepted_qty` after the count, `received_qty` before it (BR8). */
    quantity: string;
    /** False before the count: the plan is provisional ("Sementara", BR8). */
    is_counted: boolean;
};

type WithoutKey<T> = T extends unknown ? Omit<T, "plan_key"> : never;
/** The shown values of a live plan, without its key. */
export type SamplingPlanContent = WithoutKey<QCSamplingPlanLiveDTO>;

type KeyPart = string | number | boolean | null | readonly KeyPart[];

const sha256 = (tuple: readonly KeyPart[]): string => createHash("sha256").update(JSON.stringify(tuple)).digest("hex");

/**
 * The plan key (BR12): SHA-256 of one JSON tuple of the state and every shown value, as 64 lower-case
 * hexadecimal characters. JSON keeps an empty value apart from the text "null" (L267). The version part is
 * [slug, version_number, name, is_default] (sampling-standard-simplify api.md → Plan key): a rename or a move of
 * the default changes the key of each lot on that version (BR14, AC19). The document code and the revision no
 * longer name a version, so they are not in the key.
 *
 * A special plan (special-test api.md → Plan key, plan N5) hashes the same tuple with "SPECIAL" first and
 * `is_special_default` in place of `is_default`: a move of the mark changes its key (AC10), and the visual key stays (H06).
 */
export const samplingPlanKey = (plan: SamplingPlanContent, purpose: QCSamplingPlanPurposeDTO = "VISUAL"): string => {
    const tuple: KeyPart[] = plan.state === "APPLICABLE"
        ? [
            plan.state,
            [plan.standard.slug, plan.standard.version_number, plan.standard.name ?? null, (purpose === "SPECIAL" ? plan.standard.is_special_default : plan.standard.is_default) ?? null],
            plan.level,
            [plan.lot_min, plan.lot_max],
            plan.lot_qty,
            plan.is_provisional,
            [plan.cell_sample_size, plan.cell_ac],
            [plan.sample_size, plan.ac, plan.re],
            plan.full_inspection,
        ]
        : [plan.state, plan.reason, plan.reason === "UNIT_NOT_PCS" ? plan.unit : null];
    return sha256(purpose === "SPECIAL" ? ["SPECIAL", ...tuple] : tuple);
};

const DECIMAL_TEXT = /^(\d+)(?:\.(\d+))?$/;
const ZERO_FRACTION = /^0+$/;
const MAX_LOT_QTY = BigInt(QC_SAMPLING_PLAN_MAX_LOT_QTY);

/** Reads the decimal text exactly: a Decimal(18,2) value can pass 2^53, so it never goes through a float first. */
const parseQuantity = (text: string): { whole: boolean; integer: bigint } => {
    const match = DECIMAL_TEXT.exec(text);
    if (!match?.[1]) throw new RangeError(`the lot quantity "${text}" is not a non-negative decimal text`);
    const fraction = match[2];
    return { whole: fraction === undefined || ZERO_FRACTION.test(fraction), integer: BigInt(match[1]) };
};

/** A plan of rows 3 to 5 of the state table; it carries the reason and its key. */
const notApplicable = (reason: Exclude<QCSamplingPlanReasonDTO, "UNIT_NOT_PCS">, purpose: QCSamplingPlanPurposeDTO): QCSamplingPlanLiveDTO => {
    const content = { state: "NOT_APPLICABLE", reason } as const;
    return { ...content, plan_key: samplingPlanKey(content, purpose) };
};

/** BR9: the range that holds the lot quantity; a lot below the first range uses the first range. */
const rangeOf = (standard: SamplingPlanStandard, lotQty: number): SamplingPlanRange => {
    const ranges = [...standard.ranges].sort((left, right) => left.lot_min - right.lot_min);
    const first = ranges[0];
    if (!first) throw new RangeError(`the sampling standard ${standard.slug} has no lot range`);
    if (lotQty < first.lot_min) return first;
    const range = ranges.find((candidate) => candidate.lot_min <= lotQty && (candidate.lot_max === null || lotQty <= candidate.lot_max));
    if (!range) throw new RangeError(`no lot range of the sampling standard ${standard.slug} holds the lot quantity ${lotQty}`);
    return range;
};

/**
 * The live plan of one lot. The first reason that holds wins (BR13, api.md → state table rows 2 to 5):
 * a unit that is empty or not `PCS` (case and outer spaces ignored, BR7), a quantity that is not whole,
 * a quantity above 999.999.999.999, no version (no default exists, so no version is PUBLISHED: NO_ACTIVE_STANDARD).
 * Otherwise the plan of the default level of the version (BR9, BR10; sampling-standard-simplify BR12).
 * `purpose` SPECIAL gives the plan of a special test: the same values, the mark "Default Uji Khusus" in place of the
 * default mark, and the special key (special-test BR5, plan N5).
 */
export const computeSamplingPlan = (
    lot: SamplingPlanLot,
    standard: SamplingPlanStandard | null,
    purpose: QCSamplingPlanPurposeDTO = "VISUAL",
): QCSamplingPlanLiveDTO => {
    const quantity = parseQuantity(lot.quantity);
    const unit = (lot.unit ?? "").trim();
    if (unit.toUpperCase() !== "PCS") {
        const content = { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit } as const;
        return { ...content, plan_key: samplingPlanKey(content, purpose) };
    }
    if (!quantity.whole) return notApplicable("QTY_NOT_WHOLE", purpose);
    if (quantity.integer > MAX_LOT_QTY) return notApplicable("QTY_ABOVE_LIMIT", purpose);
    if (standard === null) return notApplicable("NO_ACTIVE_STANDARD", purpose);

    const lotQty = Number(quantity.integer);
    if (lotQty < 1) throw new RangeError("a lot without quantity has no live plan: the service shows its stored plan (state table row 1)");
    const range = rangeOf(standard, lotQty);
    const cell = range.cells.find((candidate) => candidate.level === standard.default_level);
    if (!cell) throw new RangeError(`the range from ${range.lot_min} of the sampling standard ${standard.slug} has no cell of level ${standard.default_level}`);

    // BR10: the limit cause wins when both causes hold (README → Clarifications, review r2). At a full
    // inspection n unit is the lot and Ac is at most n unit − 1.
    const fullInspection: QCFullInspectionReasonDTO | null =
        lotQty <= standard.full_inspection_limit ? "LIMIT" : lotQty <= cell.sample_size ? "LOT_NOT_ABOVE_SAMPLE" : null;
    const sampleSize = fullInspection === null ? cell.sample_size : lotQty;
    const ac = fullInspection === null ? cell.ac : Math.min(cell.ac, lotQty - 1);
    const content: Omit<QCSamplingPlanApplicableDTO, "plan_key"> = {
        state: "APPLICABLE",
        standard: {
            slug: standard.slug,
            version_number: standard.version_number,
            document_code: standard.document_code,
            revision: standard.revision,
            ...(standard.name !== undefined && { name: standard.name }),
            ...(purpose === "VISUAL" && standard.is_default !== undefined && { is_default: standard.is_default }),
            ...(purpose === "SPECIAL" && standard.is_special_default !== undefined && { is_special_default: standard.is_special_default }),
        },
        level: standard.default_level,
        lot_min: range.lot_min,
        lot_max: range.lot_max,
        lot_qty: lotQty,
        is_provisional: !lot.is_counted,
        cell_sample_size: cell.sample_size,
        cell_ac: cell.ac,
        sample_size: sampleSize,
        ac,
        re: ac + 1,
        full_inspection: fullInspection,
    };
    return { ...content, plan_key: samplingPlanKey(content, purpose) };
};
