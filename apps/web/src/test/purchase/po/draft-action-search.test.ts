// PU2 T17 (ui.md → List state in the URL): the search of the page "Pisah Priority".
import { describe, expect, it } from "vitest";
import { parseListSearch } from "@/lib/list-search";
import { SplitSearchSchema } from "@/features/purchase/po/split/split-search";

describe("split search", () => {
    it("keeps `kind=priority` and drops every other value", () => {
        expect(parseListSearch(SplitSearchSchema, { kind: "priority" })).toEqual({ kind: "priority" });
        for (const search of [{}, { kind: "lines" }, { kind: "other" }]) expect(parseListSearch(SplitSearchSchema, search)).toEqual({});
    });
});
