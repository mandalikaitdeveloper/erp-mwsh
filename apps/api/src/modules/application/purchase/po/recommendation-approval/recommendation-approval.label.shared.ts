import type { RmPlanningGroup } from "@prisma/client";

/**
 * The one name of a Recommendation unit for Purchase screens and logs (A1-R1-F10, A2-R1-F13, A3-R1-F9): the group, the Projection
 * name, or Discontinue, then the period. The caller picks the period format, because the approve dialog and the PO detail show the
 * month name (`Januari 2027`) and the delete log shows the number (`01/2027`). It reads no database: the caller supplies the
 * Projection name, which `loadProdevProjectionLabels` gives in one batched read.
 */
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"] as const;
const GROUP_LABEL: Record<RmPlanningGroup, string> = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" };

/**
 * A user value or a Projection name for a log line, a stored reason, or a label: every Unicode control character (`\p{Cc}`: the C0 and
 * C1 ranges, also U+0085) and the line and paragraph separators (U+2028, U+2029) go (S26, L139, A3-R2-F1). `lib/log-text.ts` removes
 * only the ASCII ranges, so the Purchase delete and approve logs use this one.
 */
export const withoutControlText = (value: string): string => value.replace(/[\p{Cc}\u2028\u2029]/gu, "");

export type UnitLabelPeriodFormat = "NAME" | "NUMBER";

export type UnitLabelParts = {
    scope: "RM_GROUP" | "PRODEV" | "DISCONTINUE";
    /** The planning group of an `RM_GROUP` unit. */
    group: RmPlanningGroup | null;
    /** The name of the Projection of a `PRODEV` unit; null reads as `Projection`. */
    projectionName: string | null;
    month: number;
    year: number;
};

const periodText = (parts: Pick<UnitLabelParts, "month" | "year">, format: UnitLabelPeriodFormat): string =>
    format === "NAME" ? `${MONTHS[parts.month - 1]} ${parts.year}` : `${String(parts.month).padStart(2, "0")}/${parts.year}`;

export const recommendationUnitLabel = (parts: UnitLabelParts, format: UnitLabelPeriodFormat): string => {
    const period = periodText(parts, format);
    if (parts.scope === "RM_GROUP") return `${parts.group ? GROUP_LABEL[parts.group] : "RM"} ${period}`;
    if (parts.scope === "PRODEV") return `Prodev ${parts.projectionName ?? "Projection"} ${period}`;
    return `Discontinue ${period}`;
};
