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
});
