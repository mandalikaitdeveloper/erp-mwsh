import type { Gap } from "./compare.js";
import type { AppliedDifference } from "./intended.js";

/** A Markdown cell: pipes and line breaks would break the table row. */
const cell = (value: string | null): string => (value === null ? "-" : value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " "));

/**
 * The GAP report (BR20, BR21): one Markdown table row per GAP, then the intended differences that removed GAPs.
 * Group, SKU, month, key, field, and the two side values; a value is the normalized text that the compare used.
 */
export function renderGapReport(input: { gaps: readonly Gap[]; applied: readonly AppliedDifference[] }): string {
    const lines: string[] = ["# Release gate: GAP report", ""];
    lines.push(input.gaps.length === 0 ? "Result: 0 GAP. Release 1 is not blocked by this compare." : `Result: ${input.gaps.length} GAP. Release 1 is blocked until each GAP is fixed or added to the intended differences (BR21).`, "");

    if (input.gaps.length > 0) {
        lines.push("| No | Group | SKU | Month | Key | Field | Kind | Side A | Side B |", "|---|---|---|---|---|---|---|---|---|");
        input.gaps.forEach((gap, index) => {
            lines.push(`| GAP-${index + 1} | ${cell(gap.group)} | ${cell(gap.sku)} | ${cell(gap.period)} | ${cell(gap.key === "" ? null : gap.key)} | ${cell(gap.field)} | ${cell(gap.kind)} | ${cell(gap.a)} | ${cell(gap.b)} |`);
        });
        lines.push("");
    }

    lines.push("## Intended differences applied", "");
    if (input.applied.length === 0) {
        lines.push("None.");
    } else {
        lines.push("| ID | Area | Removed GAP |", "|---|---|---|");
        for (const row of input.applied) lines.push(`| ${cell(row.id)} | ${cell(row.area)} | ${row.count} |`);
    }
    lines.push("");
    return lines.join("\n");
}
