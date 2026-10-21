import { describe, expect, it } from "vitest";
import {
    AnchorGroupFormSchema,
    toAnchorGroupRequest,
} from "@/features/forecast/settings/anchor-group-form.schema";

describe("AnchorGroupFormSchema", () => {
    const validForm = {
        name: "Kertas Absorb 0.6MM",
        anchor_rm_slug: "rm-absorb-06",
        anchor_unit_label: "lembar",
        units_per_pack: "100",
        stock_per_anchor_unit: "5000",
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
                stock_per_anchor_unit: 5000,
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
            stock_per_anchor_unit: "1234,56",
            members: [
                { rm_slug: "rm-tester-1", yield_per_anchor_unit: "1,75" },
            ],
        };
        const parsed = AnchorGroupFormSchema.safeParse(formWithComma);
        expect(parsed.success).toBe(true);
        if (parsed.success) {
            const dto = toAnchorGroupRequest(parsed.data);
            expect(dto.stock_per_anchor_unit).toBe(1234.56);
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

    it("rejects non-positive stock_per_anchor_unit", () => {
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, stock_per_anchor_unit: "0" }).success).toBe(false);
        expect(AnchorGroupFormSchema.safeParse({ ...validForm, stock_per_anchor_unit: "-10" }).success).toBe(false);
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

        // stock decimals > 9
        expect(AnchorGroupFormSchema.safeParse({
            ...validForm,
            stock_per_anchor_unit: "1.1234567891",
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
            stock_per_anchor_unit: 5000,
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
            stock_per_anchor_unit: String(savedGroup.stock_per_anchor_unit),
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
