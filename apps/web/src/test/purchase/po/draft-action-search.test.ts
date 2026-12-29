// PU2 T17 (ui.md → List state in the URL): the search of the three draft action pages.
import { describe, expect, it } from "vitest";
import { parseListSearch } from "@/lib/list-search";
import { MERGE_DRAFTS_MAX, MergeSearchSchema, mergeDraftsParam, mergeSelectionOf, splitSlugList } from "@/features/purchase/po/merge/merge-search";
import { SplitSearchSchema } from "@/features/purchase/po/split/split-search";
import { SupplierChangeSearchSchema, supplierChangeLinesOf } from "@/features/purchase/po/supplier-change/supplier-change-search";

const mergeOf = (search: Record<string, unknown>) => mergeSelectionOf(parseListSearch(MergeSearchSchema, search));
const slugs = (count: number) => Array.from({ length: count }, (_, index) => `dpo-${index + 1}`);

describe("merge search", () => {
    it("keeps 1 to 10 slugs of `drafts` in URL order", () => {
        expect(mergeOf({ drafts: "dpo-1" }).drafts).toEqual(["dpo-1"]);
        expect(mergeOf({ drafts: slugs(MERGE_DRAFTS_MAX).join(",") }).drafts).toEqual(slugs(MERGE_DRAFTS_MAX));
    });

    it("drops an empty part and a repeated slug", () => {
        expect(mergeOf({ drafts: " dpo-1, ,dpo-2,dpo-1 " }).drafts).toEqual(["dpo-1", "dpo-2"]);
    });

    it("drops a `drafts` value with more than 10 slugs, so the page asks for a new selection", () => {
        expect(mergeOf({ drafts: slugs(MERGE_DRAFTS_MAX + 1).join(",") })).toEqual({ drafts: [], main: null });
    });

    it("`main` defaults to the first slug", () => {
        expect(mergeOf({ drafts: "dpo-3,dpo-1" }).main).toBe("dpo-3");
    });

    it("`main` keeps a slug of `drafts` and falls back to the first for a slug outside it", () => {
        expect(mergeOf({ drafts: "dpo-3,dpo-1", main: "dpo-1" }).main).toBe("dpo-1");
        expect(mergeOf({ drafts: "dpo-3,dpo-1", main: "dpo-9" }).main).toBe("dpo-3");
    });

    it("a URL without `drafts` has no drafts and no main draft", () => {
        expect(mergeOf({})).toEqual({ drafts: [], main: null });
    });

    it("the link text puts the main draft first", () => {
        expect(mergeDraftsParam(["dpo-2", "dpo-1"])).toBe("dpo-2,dpo-1");
        expect(splitSlugList(mergeDraftsParam(["dpo-2", "dpo-1"]))).toEqual(["dpo-2", "dpo-1"]);
    });
});

describe("split search", () => {
    it("`kind` defaults to `lines`", () => {
        expect(parseListSearch(SplitSearchSchema, {})).toEqual({ kind: "lines" });
    });

    it("`kind` keeps `priority` and drops an unknown value", () => {
        expect(parseListSearch(SplitSearchSchema, { kind: "priority" })).toEqual({ kind: "priority" });
        expect(parseListSearch(SplitSearchSchema, { kind: "other" })).toEqual({ kind: "lines" });
    });
});

describe("supplier change search", () => {
    it("`lines` defaults to all lines (no slug list)", () => {
        expect(supplierChangeLinesOf(parseListSearch(SupplierChangeSearchSchema, {}))).toBeUndefined();
    });

    it("`lines` keeps the line slugs in URL order", () => {
        expect(supplierChangeLinesOf(parseListSearch(SupplierChangeSearchSchema, { lines: "poi-b,poi-a" }))).toEqual(["poi-b", "poi-a"]);
    });

    it("an empty `lines` means all lines", () => {
        expect(supplierChangeLinesOf(parseListSearch(SupplierChangeSearchSchema, { lines: " , " }))).toBeUndefined();
    });
});
