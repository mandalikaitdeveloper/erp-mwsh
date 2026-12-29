// T49 (BR10, BR11, BR13; AC16, AC17, AC18): the form schema and the converters of the Pisah Draft page.
import { describe, expect, test } from "vitest";
import { RequestSplitPreviewSchema, RequestSplitSchema } from "@erp/shared/purchase/po/split/split.schema";
import {
    SPLIT_MAX_PARTS,
    SplitFormSchema,
    buildSplitFormDefaults,
    remainingOf,
    sentCellPath,
    toSplitPreviewRequest,
    toSplitRequest,
    unallocatedText,
    type SplitFormValues,
} from "@/features/purchase/po/split/split-form.schema";

const line = (slug: string, over: Partial<SplitFormValues["lines"][number]> = {}): SplitFormValues["lines"][number] => ({
    line_slug: slug, label: slug, unit: "pcs", whole: false, original: 10000, keep: 10000, parts: [0], ...over,
});
const values = (lines: SplitFormValues["lines"], over: Partial<SplitFormValues> = {}): SplitFormValues => ({
    expected_version: 3, kind: "LINES", reason: "", lines, ...over,
});
const UUID = "0b9f3a52-2d7f-4a1e-8f3a-0f2f6f6f6f6f";

describe("remainingOf (BR11, AC17)", () => {
    test("AC16: 10.000 = 6.000 stays + 4.000 moved leaves 0", () => {
        expect(remainingOf(line("a", { keep: 6000, parts: [4000] }))).toBe(0);
    });
    test("AC17: 10.000 with 6.000 and 3.000 leaves 1.000", () => {
        expect(remainingOf(line("a", { keep: 6000, parts: [3000] }))).toBe(1000);
    });
    test("adds decimals without float drift", () => {
        expect(remainingOf(line("a", { original: 0.3, keep: 0.1, parts: [0.2] }))).toBe(0);
    });
    test("a negative remainder when the parts are above the line", () => {
        expect(remainingOf(line("a", { keep: 6000, parts: [5000] }))).toBe(-1000);
    });
});

describe("SplitFormSchema precision (BR11)", () => {
    test("an RM line accepts 2 decimals and refuses 3", () => {
        expect(SplitFormSchema.safeParse(values([line("a", { keep: 9999.99, parts: [0.01] })])).success).toBe(true);
        const bad = SplitFormSchema.safeParse(values([line("a", { keep: 9999.999, parts: [0.001] })]));
        expect(bad.success).toBe(false);
        if (!bad.success) expect(bad.error.issues.map((issue) => issue.path.join("."))).toContain("lines.0.parts.0");
    });
    test("an FG line accepts whole units only, in the part and in the kept quantity", () => {
        expect(SplitFormSchema.safeParse(values([line("a", { whole: true, keep: 6000, parts: [4000] })])).success).toBe(true);
        const bad = SplitFormSchema.safeParse(values([line("a", { whole: true, keep: 6000.5, parts: [3999.5] })]));
        expect(bad.success).toBe(false);
        if (!bad.success) {
            const paths = bad.error.issues.map((issue) => issue.path.join("."));
            expect(paths).toContain("lines.0.parts.0");
            expect(paths).toContain("lines.0.keep");
        }
    });
    test("a negative quantity is refused", () => {
        expect(SplitFormSchema.safeParse(values([line("a", { parts: [-500] })])).success).toBe(false);
    });
    test("at most 10 parts", () => {
        expect(SPLIT_MAX_PARTS).toBe(10);
        expect(SplitFormSchema.safeParse(values([line("a", { keep: 0, original: 0, parts: Array(10).fill(0) })])).success).toBe(true);
        expect(SplitFormSchema.safeParse(values([line("a", { keep: 0, original: 0, parts: Array(11).fill(0) })])).success).toBe(false);
    });
    test("the reason holds at most 500 characters", () => {
        expect(SplitFormSchema.safeParse(values([line("a")], { reason: "x".repeat(500) })).success).toBe(true);
        expect(SplitFormSchema.safeParse(values([line("a")], { reason: "x".repeat(501) })).success).toBe(false);
    });
});

describe("toSplitRequest and toSplitPreviewRequest (AC16, BR10)", () => {
    test("AC16: three RM lines split 6.000 stays and 4.000 moves", () => {
        const form = values(["botol", "tutup", "label"].map((slug) => line(slug, { keep: 6000, parts: [4000] })), { reason: " Dua pengiriman " });
        expect(toSplitRequest(form)).toEqual({
            expected_version: 3, kind: "LINES", reason: "Dua pengiriman",
            parts: [{ lines: [{ line_slug: "botol", quantity: 4000 }, { line_slug: "tutup", quantity: 4000 }, { line_slug: "label", quantity: 4000 }] }],
            keep: [{ line_slug: "botol", quantity: 6000 }, { line_slug: "tutup", quantity: 6000 }, { line_slug: "label", quantity: 6000 }],
        });
    });
    test("the output passes the shared request schema", () => {
        const form = values([line("botol", { keep: 6000, parts: [4000] })]);
        expect(RequestSplitSchema.safeParse({ ...toSplitRequest(form), idempotency_key: UUID }).success).toBe(true);
        expect(RequestSplitPreviewSchema.safeParse(toSplitPreviewRequest(form)).success).toBe(true);
    });
    test("an empty part column is dropped and the others keep their order", () => {
        const form = values([line("a", { keep: 5000, parts: [0, 2000, 3000] }), line("b", { keep: 10000, parts: [0, 0, 0] })]);
        expect(toSplitRequest(form)).toMatchObject({
            parts: [{ lines: [{ line_slug: "a", quantity: 2000 }] }, { lines: [{ line_slug: "a", quantity: 3000 }] }],
            keep: [{ line_slug: "a", quantity: 5000 }],
        });
    });
    test("a line that no part names is not sent, and a whole-line move keeps 0", () => {
        const form = values([line("a", { keep: 0, parts: [10000] }), line("b")]);
        const body = toSplitRequest(form);
        expect(body.keep).toEqual([{ line_slug: "a", quantity: 0 }]);
        expect(body.parts).toEqual([{ lines: [{ line_slug: "a", quantity: 10000 }] }]);
    });
    test("the preview waits (null) while no part holds a quantity", () => {
        expect(toSplitPreviewRequest(values([line("a")]))).toBeNull();
    });
    test("the preview of a split carries no reason", () => {
        expect(toSplitPreviewRequest(values([line("a", { keep: 6000, parts: [4000] })], { reason: "x" }))).toEqual({
            expected_version: 3, kind: "LINES",
            parts: [{ lines: [{ line_slug: "a", quantity: 4000 }] }], keep: [{ line_slug: "a", quantity: 6000 }],
        });
    });
    test("BR13: kind PRIORITY sends no parts and no keep", () => {
        const form = values([line("a")], { kind: "PRIORITY", reason: "" });
        expect(toSplitPreviewRequest(form)).toEqual({ expected_version: 3, kind: "PRIORITY" });
        expect(toSplitRequest(form)).toEqual({ expected_version: 3, kind: "PRIORITY", reason: null });
    });
});

describe("sentCellPath (AC18)", () => {
    test("maps a request index back to the table cell, past empty columns and unnamed lines", () => {
        const form = values([line("a", { keep: 10000, parts: [0, 0, 0] }), line("b", { keep: 6000, parts: [0, 1000, 3000] }), line("c", { keep: 5000, parts: [0, 0, 5000] })]);
        expect(sentCellPath(form, 0, 0)).toBe("lines.1.parts.1");
        expect(sentCellPath(form, 1, 0)).toBe("lines.1.parts.2");
        expect(sentCellPath(form, 1, 1)).toBe("lines.2.parts.2");
        expect(sentCellPath(form, 2, 0)).toBeNull();
        expect(sentCellPath(form, 1, 2)).toBeNull();
    });
});

describe("unallocatedText (AC17)", () => {
    test("names the remainder with its unit", () => {
        expect(unallocatedText(values([line("a", { label: "Botol 30 ml", keep: 6000, parts: [3000] })]))).toBe("Unallocated Quantity: sisa 1.000 pcs (Botol 30 ml)");
    });
    test("is null when every remainder is 0", () => {
        expect(unallocatedText(values([line("a", { keep: 6000, parts: [4000] })]))).toBeNull();
    });
    test("says so when the parts are above the line", () => {
        expect(unallocatedText(values([line("a", { label: "Botol", keep: 6000, parts: [5000] })]))).toBe("Quantity Mismatch: lebih 1.000 pcs (Botol)");
    });
});

describe("buildSplitFormDefaults (BR11)", () => {
    const po = {
        version: 3,
        items: [
            { slug: "l1", ordered_qty: 10000, unit: { id: 1, name: "pcs" }, item: { id: "i1", sku: "RM-1", name: "Botol 30 ml", type: "RM" as const } },
            { slug: "l2", ordered_qty: 500, unit: { id: 1, name: "pcs" }, item: { id: "i2", sku: "FG-1", name: "Parfum", type: "FG" as const } },
        ],
    };
    test("every line keeps the whole quantity with one empty part, and FG is whole-only", () => {
        const form = buildSplitFormDefaults(po, "LINES");
        expect(form.lines).toEqual([
            { line_slug: "l1", label: "RM-1 · Botol 30 ml", unit: "pcs", whole: false, original: 10000, keep: 10000, parts: [0] },
            { line_slug: "l2", label: "FG-1 · Parfum", unit: "pcs", whole: true, original: 500, keep: 500, parts: [0] },
        ]);
        expect(form).toMatchObject({ expected_version: 3, kind: "LINES", reason: "" });
    });
});
