import type { Gap } from "./compare.js";
import type { AppliedDifference, MultiRuleGap } from "./intended.js";
import type { RunState } from "./export-results.js";

export type SideRunState = { fg_run?: RunState; rm_run?: RunState };

/** A Markdown cell: pipes and line breaks would break the table row. */
const cell = (value: string | null): string => (value === null ? "-" : value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " "));

/**
 * The GAP report (BR20, BR21): one Markdown table row per GAP, then the intended differences that removed GAPs.
 * Group, SKU, month, key, field, and the two side values; a value is the normalized text that the compare used.
 */
export function renderGapReport(input: { gaps: readonly Gap[]; applied: readonly AppliedDifference[]; multiRule?: readonly MultiRuleGap[]; runStates?: { a: SideRunState; b: SideRunState } }): string {
    const lines: string[] = ["# Release gate: GAP report", ""];
    // The run state of each side (Q1): a skipped RM run means that side served the RM planning of the active FG mode.
    if (input.runStates) {
        const describe = (state: SideRunState): string => `FG run ${state.fg_run ?? "not recorded"}, RM run ${state.rm_run ?? "not recorded"}`;
        lines.push(`Run state side A: ${describe(input.runStates.a)}.`, `Run state side B: ${describe(input.runStates.b)}.`, "");
    }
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

    // S12e BR27: a removed GAP that obeys two or more rows; each of those rows counts it above.
    if (input.multiRule && input.multiRule.length > 0) {
        lines.push("## GAPs with several rules", "", "| SKU | Group | Key | Field | Side A | Side B | Rules |", "|---|---|---|---|---|---|---|");
        for (const { gap, rules } of input.multiRule) {
            lines.push(`| ${cell(gap.sku)} | ${cell(gap.group)} | ${cell(gap.key === "" ? null : gap.key)} | ${cell(gap.field)} | ${cell(gap.a)} | ${cell(gap.b)} | ${cell(rules.join(", "))} |`);
        }
        lines.push("");
    }

    // T8h (Q30): a rule with `list_values` lists each GAP it removed with both values, so a corrected value stays visible to a reader.
    const listed = input.applied.flatMap((row) => (row.removed ?? []).map((value) => ({ id: row.id, ...value })));
    if (listed.length > 0) {
        lines.push("## Corrected lines (Q30)", "", "| ID | SKU | Key | Field | Side A | Side B |", "|---|---|---|---|---|---|");
        for (const value of listed) lines.push(`| ${cell(value.id)} | ${cell(value.sku)} | ${cell(value.key === "" ? null : value.key)} | ${cell(value.field)} | ${cell(value.a)} | ${cell(value.b)} |`);
        lines.push("");
    }
    return lines.join("\n");
}
