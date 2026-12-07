// Sampling plan of one lot (docs/modules/qc/sampling-standard/api.md → Sampling plan, Plan key; BR7–BR13).
// Pure (A09, P1): no database, no clock, no environment. The service reads the active version (BR6) and the
// lot, and decides row 1 of the state table (a lot without HOLD quantity). This file covers rows 2 to 6.
import { createHash } from "node:crypto";
import type { QCFullInspectionReasonDTO, QCInspectionLevelDTO } from "@erp/shared/enums";
import {
    QC_SAMPLING_PLAN_MAX_LOT_QTY,
    type QCSamplingPlanApplicableDTO,
    type QCSamplingPlanLiveDTO,
    type QCSamplingPlanReasonDTO,
} from "@erp/shared/qc/incoming/incoming.schema";

export type SamplingPlanCell = { level: QCInspectionLevelDTO; sample_size: number; ac: number };
/** One lot range; `lot_max` null is the open last range. */
export type SamplingPlanRange = { lot_min: number; lot_max: number | null; cells: readonly SamplingPlanCell[] };

/** The active version with its matrix. */
export type SamplingPlanStandard = {
    slug: string;
    version_number: number;
    document_code: string;
    revision: string;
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
 * hexadecimal characters. JSON keeps an empty value apart from the text "null" (L267). The version part
 * holds the slug and the number, document code, and revision that the plan shows; a published version
 * never changes them (BR2).
 */
export const samplingPlanKey = (plan: SamplingPlanContent): string => {
    if (plan.state === "APPLICABLE") {
        return sha256([
            plan.state,
            [plan.standard.slug, plan.standard.version_number, plan.standard.document_code, plan.standard.revision],
            plan.level,
            [plan.lot_min, plan.lot_max],
            plan.lot_qty,
            plan.is_provisional,
            [plan.cell_sample_size, plan.cell_ac],
            [plan.sample_size, plan.ac, plan.re],
            plan.full_inspection,
        ]);
    }
    return sha256([plan.state, plan.reason, plan.reason === "UNIT_NOT_PCS" ? plan.unit : null]);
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
const notApplicable = (reason: Exclude<QCSamplingPlanReasonDTO, "UNIT_NOT_PCS">): QCSamplingPlanLiveDTO => {
    const content = { state: "NOT_APPLICABLE", reason } as const;
    return { ...content, plan_key: samplingPlanKey(content) };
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
 * a quantity above 999.999.999.999, no active version. Otherwise the plan of the default level (BR9, BR10).
 */
export const computeSamplingPlan = (lot: SamplingPlanLot, standard: SamplingPlanStandard | null): QCSamplingPlanLiveDTO => {
    const quantity = parseQuantity(lot.quantity);
    const unit = (lot.unit ?? "").trim();
    if (unit.toUpperCase() !== "PCS") {
        const content = { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit } as const;
        return { ...content, plan_key: samplingPlanKey(content) };
    }
    if (!quantity.whole) return notApplicable("QTY_NOT_WHOLE");
    if (quantity.integer > MAX_LOT_QTY) return notApplicable("QTY_ABOVE_LIMIT");
    if (standard === null) return notApplicable("NO_ACTIVE_STANDARD");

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
    return { ...content, plan_key: samplingPlanKey(content) };
};
