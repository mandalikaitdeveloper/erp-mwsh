import { describe, expect, it } from "vitest";
import { parseListSearch } from "@/lib/list-search";
import { EditDraftSearchSchema } from "@/features/purchase/po/po-wizard-search";

describe("edit route search: focus and line (frontend-route)", () => {
    it("keeps a known focus action and a line slug", () => {
        expect(parseListSearch(EditDraftSearchSchema, { focus: "FILL_ETA", line: "poi-rm-a" })).toEqual({ focus: "FILL_ETA", line: "poi-rm-a" });
    });

    it("drops an unknown focus value and an invalid line instead of throwing", () => {
        expect(parseListSearch(EditDraftSearchSchema, { focus: "DROP_TABLE", line: 12 })).toEqual({});
        expect(parseListSearch(EditDraftSearchSchema, { focus: "FILL_ETA", line: "x".repeat(300) })).toEqual({ focus: "FILL_ETA" });
    });
});
