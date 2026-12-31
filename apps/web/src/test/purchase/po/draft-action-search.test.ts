// PU2 T17 (ui.md → List state in the URL): the search of the page "Pisah Priority".
import { describe, expect, it } from "vitest";
import { parseListSearch } from "@/lib/list-search";
import { SplitSearchSchema } from "@/features/purchase/po/split/split-search";

describe("split search", () => {
    it("`kind` defaults to `lines`", () => {
        expect(parseListSearch(SplitSearchSchema, {})).toEqual({ kind: "lines" });
    });

    it("`kind` keeps `priority` and drops an unknown value", () => {
        expect(parseListSearch(SplitSearchSchema, { kind: "priority" })).toEqual({ kind: "priority" });
        expect(parseListSearch(SplitSearchSchema, { kind: "other" })).toEqual({ kind: "lines" });
    });
});
