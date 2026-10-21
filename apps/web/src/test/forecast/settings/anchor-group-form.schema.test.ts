import { describe, expect, it } from "vitest";
import {
    AnchorGroupFormSchema,
    formatConversionPreview,
    toAnchorGroupRequest,
} from "@/features/forecast/settings/anchor-group-form.schema";

describe("AnchorGroupFormSchema", () => {
    const validForm = {
        name: "Kertas Absorb 0.6MM",
        anchor_rm_slug: "rm-absorb-06",
        anchor_unit_label: "lembar",
        units_per_pack: "100",
        reference_packs: "140",
        reference_stock_quantity: "5000",
        minimum_order_packs: "20",
        members: [
            { rm_slug: "rm-tester-1", yield_per_anchor_unit: "2.5" },
            { rm_slug: "rm-tester-2", yield_per_anchor_unit: "10" },
        ],
    };

    it("validates valid form values and converts strings to numbers", () => {
        const parsed = AnchorGroupFormSchema.safeParse(validForm);
        expect(parsed.success).toBe(true);

        if (parsed.success) {
            const dto = toAnchorGroupRequest(parsed.data);
            expect(dto).toEqual({
                name: "Kertas Absorb 0.6MM",
                anchor_rm_slug: "rm-absorb-06",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                reference_packs: 140,
                reference_stock_quantity: 5000,
                minimum_order_packs: 20,
                safety_percentage: 25,
                members: [
                    { rm_slug: "rm-tester-1", yield_per_anchor_unit: 2.5 },
                    { rm_slug: "rm-tester-2", yield_per_anchor_unit: 10 },
                ],
            });
        }
    });

    it("handles decimal comma in numeric fields", () => {
        const formWithComma = {
            ...validForm,
            reference_stock_quantity: "1234,56",
            members: [
                { rm_slug: "rm-tester-1", yield_per_anchor_unit: "1,75" },
            ],
        };
        const parsed = AnchorGroupFormSchema.safeParse(formWithComma);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            const dto = toAnchorGroupRequest(parsed.data);
            expect(dto.reference_stock_quantity).toBe(1234.56);
            expect(dto.members[0].yield_per_anchor_unit).toBe(1.75);
        }
    });

    it("rejects empty name, anchor RM, and unit label", () => {
        const result = AnchorGroupFormSchema.safeParse({
            ...validForm,
            name: "",
            anchor_rm_slug: "",
            anchor_unit_label: "",
        });
        expect(result.success).toBe(false);
    });

    it("rejects non-positive units_per_pack or non-integer", () => {
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, units_per_pack: "0" }).success).toBe(false);
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, units_per_pack: "-5" }).success).toBe(false);
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, units_per_pack: "1.5" }).success).toBe(false);
    });

    it("rejects non-positive reference_stock_quantity", () => {
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, reference_stock_quantity: "0" }).success).toBe(false);
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, reference_stock_quantity: "-10" }).success).toBe(false);
    });

    it("rejects reference_packs that is zero, negative, or not an integer", () => {
        for (const reference_packs of ["0", "-1", "1.5", ""]) {
            expect(AnchorGroupFormSchema.safeParse({ ...validForm, reference_packs }).success).toBe(false);
        }
    });

    it("converts an empty minimum order to null and keeps a number otherwise", () => {
        const empty = AnchorGroupFormSchema.safeParse({ ...validForm, minimum_order_packs: "" });
        expect(empty.success).toBe(true);
        if (empty.success) expect(toAnchorGroupRequest(empty.data).minimum_order_packs).toBeNull();

        const spaces = AnchorGroupFormSchema.safeParse({ ...validForm, minimum_order_packs: "   " });
        expect(spaces.success).toBe(true);
        if (spaces.success) expect(toAnchorGroupRequest(spaces.data).minimum_order_packs).toBeNull();
    });

    it("rejects a minimum order that is zero, fractional, or above 100000", () => {
        for (const minimum_order_packs of ["0", "1.5", "100001", "abc"]) {
            expect(AnchorGroupFormSchema.safeParse({ ...validForm, minimum_order_packs }).success).toBe(false);
        }
    });

    it("formats the read-only conversion line from the inputs", () => {
        expect(formatConversionPreview({
            anchor_unit_label: "lembar", units_per_pack: "100", reference_packs: "140", reference_stock_quantity: "5000",
        })).toBe("1 lembar = 0,357142857 satuan stok RM · 1 pack = 35,714285714 satuan stok RM");
        expect(formatConversionPreview({
            anchor_unit_label: "lembar", units_per_pack: "100", reference_packs: "", reference_stock_quantity: "5000",
        })).toBeNull();
    });

    it("rejects empty members array", () => {
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, members: [] }).success).toBe(false);
    });

    it("rejects member with non-positive yield", () => {
        const result = AnchorGroupFormSchema.safeParse({
            ...validForm,
            members: [{ rm_slug: "rm-tester-1", yield_per_anchor_unit: "0" }],
        });
        expect(result.success).toBe(false);
    });

    it("rejects duplicate member RM slugs", () => {
        const result = AnchorGroupFormSchema.safeParse({
            ...validForm,
            members: [
                { rm_slug: "rm-tester-1", yield_per_anchor_unit: "2" },
                { rm_slug: "rm-tester-1", yield_per_anchor_unit: "3" },
            ],
        });
        expect(result.success).toBe(false);
    });

    it("rejects anchor RM included in members", () => {
        const result = AnchorGroupFormSchema.safeParse({
            ...validForm,
            anchor_rm_slug: "rm-same",
            members: [
                { rm_slug: "rm-same", yield_per_anchor_unit: "2" },
            ],
        });
        expect(result.success).toBe(false);
    });

    it("enforces shared schema bounds and decimal limits on numeric conversions", () => {
        // yield decimals > 6
        expect(AnchorGroupFormSchema.safeParse({
            ...validForm,
            members: [{ rm_slug: "rm-tester-1", yield_per_anchor_unit: "1.1234567" }],
        }).success).toBe(false);

        // reference weight decimals > 9
        expect(AnchorGroupFormSchema.safeParse({
            ...validForm,
            reference_stock_quantity: "1.1234567891",
        }).success).toBe(false);

        // units_per_pack > 100_000
        expect(AnchorGroupFormSchema.safeParse({
            ...validForm,
            units_per_pack: "100001",
        }).success).toBe(false);

        // yield > 1_000_000
        expect(AnchorGroupFormSchema.safeParse({
            ...validForm,
            members: [{ rm_slug: "rm-tester-1", yield_per_anchor_unit: "1000001" }],
        }).success).toBe(false);
    });

    it("defaults safety_percentage to 25 and converts to number in DTO", () => {
        const parsed = AnchorGroupFormSchema.safeParse(validForm);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            expect(parsed.data.safety_percentage).toBe("25");
            const dto = toAnchorGroupRequest(parsed.data);
            expect(dto.safety_percentage).toBe(25);
        }
    });

    it("accepts safety_percentage boundaries 0 and 200", () => {
        const parse0 = AnchorGroupFormSchema.safeParse({ ...validForm, safety_percentage: "0" });
        expect(parse0.success).toBe(true);
        if (parse0.success) {
            expect(toAnchorGroupRequest(parse0.data).safety_percentage).toBe(0);
        }

        const parse200 = AnchorGroupFormSchema.safeParse({ ...validForm, safety_percentage: "200" });
        expect(parse200.success).toBe(true);
        if (parse200.success) {
            expect(toAnchorGroupRequest(parse200.data).safety_percentage).toBe(200);
        }
    });

    it("rejects safety_percentage below 0 and above 200 (-1 and 201)", () => {
        const parseNeg = AnchorGroupFormSchema.safeParse({ ...validForm, safety_percentage: "-1" });
        expect(parseNeg.success).toBe(false);

        const parse201 = AnchorGroupFormSchema.safeParse({ ...validForm, safety_percentage: "201" });
        expect(parse201.success).toBe(false);
    });

    it("preserves safety_percentage across edit round trip", () => {
        const savedGroup = {
            id: 1,
            name: "Kertas Absorb 0.6MM",
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            stock_per_anchor_unit: 0.357142857,
            reference_packs: 140,
            reference_stock_quantity: 5000,
            minimum_order_packs: null,
            safety_percentage: 15.5,
            is_valid: true,
            invalid_reasons: [],
            items: [
                { rm_slug: "rm-absorb-06", rm_barcode: null, rm_name: "KA 0.6", role: "ANCHOR" as const, yield_per_anchor_unit: null },
                { rm_slug: "rm-tester-1", rm_barcode: null, rm_name: "KT 1", role: "MEMBER" as const, yield_per_anchor_unit: 2.5 },
            ],
            updated_by: null,
            updated_at: new Date().toISOString(),
        };

        const formValues = {
            name: savedGroup.name,
            anchor_rm_slug: savedGroup.items[0].rm_slug,
            anchor_unit_label: savedGroup.anchor_unit_label,
            units_per_pack: String(savedGroup.units_per_pack),
            reference_packs: String(savedGroup.reference_packs),
            reference_stock_quantity: String(savedGroup.reference_stock_quantity),
            minimum_order_packs: "",
            safety_percentage: String(savedGroup.safety_percentage),
            members: [
                { rm_slug: savedGroup.items[1].rm_slug, yield_per_anchor_unit: String(savedGroup.items[1].yield_per_anchor_unit) },
            ],
        };

        const parsed = AnchorGroupFormSchema.safeParse(formValues);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            const dto = toAnchorGroupRequest(parsed.data);
            expect(dto.safety_percentage).toBe(15.5);
        }
    });
});
