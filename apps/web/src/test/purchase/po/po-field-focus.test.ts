import { describe, expect, it } from "vitest";
import { parseListSearch } from "@/lib/list-search";
import { EditDraftSearchSchema, parseDetailDraftSearch } from "@/features/purchase/po/po-wizard-search";

describe("edit route search: focus and line (frontend-route)", () => {
    it("keeps a known focus action and a line slug", () => {
        expect(parseListSearch(EditDraftSearchSchema, { focus: "FILL_ETA", line: "poi-rm-a" })).toEqual({ focus: "FILL_ETA", line: "poi-rm-a" });
    });

    it("drops an unknown focus value and an invalid line instead of throwing", () => {
        expect(parseListSearch(EditDraftSearchSchema, { focus: "DROP_TABLE", line: 12 })).toEqual({});
        expect(parseListSearch(EditDraftSearchSchema, { focus: "FILL_ETA", line: "x".repeat(300) })).toEqual({ focus: "FILL_ETA" });
    });
});

describe("PO detail search in the parent route", () => {
    it("clears invalid raw edit, focus and line values after the route merges search", () => {
        const raw = { edit: "unknown", focus: "other", line: 12 };
        expect({ ...raw, ...parseDetailDraftSearch(raw) }).toStrictEqual({ edit: undefined, focus: undefined, line: undefined });
    });

    it("keeps a valid edit section and focus when a line slug is invalid", () => {
        const raw = { edit: "po-charges", focus: "SET_PAYMENT_TERMS", line: "x".repeat(121) };
        expect(parseDetailDraftSearch(raw)).toStrictEqual({ ...raw, line: undefined });
    });
});
