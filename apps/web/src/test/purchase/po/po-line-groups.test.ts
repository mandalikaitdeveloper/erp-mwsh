import { describe, expect, test } from "vitest";
import { getPurchaseOrderLineGroups, PURCHASE_ORDER_LINE_GROUP_TONES } from "@/features/purchase/po/po-line-groups";

const row = (poSlug: string, lineSlug: string) => ({ po: { slug: poSlug }, line: { slug: lineSlug } });

describe("getPurchaseOrderLineGroups", () => {
    test("marks the first row of each PO and alternates two tones", () => {
        const groups = getPurchaseOrderLineGroups([row("a", "a1"), row("a", "a2"), row("b", "b1"), row("c", "c1"), row("c", "c2")]);
        const [even, odd] = PURCHASE_ORDER_LINE_GROUP_TONES;

        expect([...groups.entries()]).toEqual([
            ["a1", { isGroupStart: true, tone: even }],
            ["a2", { isGroupStart: false, tone: even }],
            ["b1", { isGroupStart: true, tone: odd }],
            ["c1", { isGroupStart: true, tone: even }],
            ["c2", { isGroupStart: false, tone: even }],
        ]);
    });

    test("returns an empty map for no rows", () => {
        expect(getPurchaseOrderLineGroups([]).size).toBe(0);
    });

    test("uses the first two Forecast group tones", () => {
        expect(PURCHASE_ORDER_LINE_GROUP_TONES).toEqual(["bg-primary/5", "bg-info/10"]);
    });
});
