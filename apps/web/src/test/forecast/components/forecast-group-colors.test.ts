import type { Cell } from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { applyForecastRowColors, getForecastGroupColors } from "@/features/forecast/components/forecast-group-colors";

function row(fg_slug: string, rank: number | null, group: string | null): ResponseForecastDTO {
    // reason: These pure helpers read only the fields provided here.
    return { fg_slug, forecast_group_rank: rank, forecast_group: group ? { id: group, name: group, role: "MAIN_BOTTLE" } : null } as ResponseForecastDTO;
}

describe("forecast group colors", () => {
    it("assigns rank tints, appearance cycle, and the boundary", () => {
        const rows = [row("one", 1, "one"), row("two", 2, "two"), row("six", 6, "six"), row("seven", 7, "z"), row("seven-next", 7, "z"), row("other", null, "a"), row("none", null, null)];
        expect([...getForecastGroupColors(rows)]).toEqual([
            ["one", "bg-highlight/12"], ["two", "bg-highlight/20"], ["six", "bg-highlight/20"],
            ["seven", "bg-primary/5 border-t-4 border-t-highlight"], ["seven-next", "bg-primary/5"], ["other", "bg-info/10"],
        ]);
        expect(getForecastGroupColors([rows[3]!]).get("seven")).toBe("bg-primary/5");
        expect(getForecastGroupColors([rows[0]!, rows[6]!]).get("none")).toBe("border-t-4 border-t-highlight");
    });

    it("alternates ranks three and four and cycles seven distinct groups", () => {
        const ranks = getForecastGroupColors([row("three", 3, "three"), row("four", 4, "four")]);
        expect(ranks.get("three")).toBe("bg-highlight/12");
        expect(ranks.get("four")).toBe("bg-highlight/20");
        const groups = getForecastGroupColors(Array.from({ length: 7 }, (_, i) => row(`fg-${i}`, null, `group-${i}`)));
        expect(groups.get("fg-6")).toBe(groups.get("fg-0"));
    });

    it("adds the left border only to top ranked first cells", () => {
        const top = row("one", 1, "one");
        const other = row("seven", 7, "seven");
        const columns = applyForecastRowColors([{ id: "first" }, { id: "second" }], getForecastGroupColors([top, other]));
        // reason: The callback does not read the cell argument.
        const cell = {} as Cell<ResponseForecastDTO, unknown>;
        expect(columns[0]!.meta!.getCellClassName!(top, cell)).toBe("py-1.5 align-middle bg-highlight/12 border-l-4 border-l-highlight");
        expect(columns[1]!.meta!.getCellClassName!(top, cell)).toBe("py-1.5 align-middle bg-highlight/12");
        expect(columns[0]!.meta!.getCellClassName!(other, cell)).toBe("py-1.5 align-middle bg-primary/5 border-t-4 border-t-highlight");
    });
});
