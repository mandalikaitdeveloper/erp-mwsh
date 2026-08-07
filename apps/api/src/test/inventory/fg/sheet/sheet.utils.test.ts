import { describe, test, expect } from "bun:test";
import { fgToDataRow } from "../../../../modules/application/inventory/fg/sheet/sheet.utils.js";
import { Prisma } from "@prisma/client";
import type { FinishGood, FinishGoodSize, FinishGoodCategory, Unit, FinishGoodForecastParam } from "@prisma/client";

type FGWithRelations = FinishGood & {
    size:           FinishGoodSize | null;
    category:       FinishGoodCategory | null;
    unit:           Unit | null;
    forecast_param: FinishGoodForecastParam | null;
};

function makeFG(overrides: Partial<FGWithRelations> = {}): FGWithRelations {
    return {
        id:          "550e8400-e29b-41d4-a716-446655440000",
        code:        "FG-001",
        slug:        "fg-001",
        name:        "Test FG",
        gender:      "UNISEX",
        status:      "ACTIVE",
        category_id: 1,
        size_id:     1,
        unit_id:     1,
        description: null,
        is_others:   false,
        updated_by:  null,
        created_at:  new Date(),
        updated_at:  new Date(),
        deleted_at:  null,
        size:     { id: 1, size: 40 },
        category: { id: 1, name: "T-Shirt", slug: "t-shirt" },
        unit:     { id: 1, name: "PCS", slug: "pcs" },
        forecast_param: {
            fg_id:                            "550e8400-e29b-41d4-a716-446655440000",
            z_value:                          new Prisma.Decimal("1.65"),
            lead_time:                        14,
            distribution_percentage:          new Prisma.Decimal("30.5"),
            safety_percentage:                new Prisma.Decimal("15.25"),
            reference_distribution_percentage: null,
            forecast_group_id:                null,
            forecast_role:                    null,
            mirror_source_fg_id:              null,
            created_at:                       new Date(),
            updated_at:                       new Date(),
        },
        ...overrides,
    };
}

describe("fgToDataRow", () => {
    test("returns 9 values in correct order B-J", () => {
        const row = fgToDataRow(makeFG());
        expect(row).toHaveLength(9);
        expect(row[0]).toBe("FG-001");          // B: CODE
        expect(row[1]).toBe("15.25");           // C: SAFETY
        expect(row[2]).toBe("Test FG");         // D: NAME
        expect(row[3]).toBe("T-Shirt");         // E: CATEGORY
        expect(row[4]).toBe("UNISEX");          // F: GENDER
        expect(row[5]).toBe("40");              // G: SIZE
        expect(row[6]).toBe("PCS");             // H: UOM
        expect(row[7]).toBe("30.5");            // I: DISTRIBUTION
        expect(row[8]).toBe("FALSE");           // J: OTHERS
    });

    test("is_others true writes uppercase TRUE", () => {
        expect(fgToDataRow(makeFG({ is_others: true }))[8]).toBe("TRUE");
    });

    test("null category returns empty string", () => {
        const row = fgToDataRow(makeFG({ category: null, category_id: null }));
        expect(row[3]).toBe("");
    });

    test("null size returns empty string", () => {
        const row = fgToDataRow(makeFG({ size: null, size_id: null }));
        expect(row[5]).toBe("");
    });

    test("null unit returns empty string", () => {
        const row = fgToDataRow(makeFG({ unit: null, unit_id: null }));
        expect(row[6]).toBe("");
    });

    test("null forecast_param safety returns '0'", () => {
        const row = fgToDataRow(makeFG({ forecast_param: null }));
        expect(row[1]).toBe("0");
    });

    test("null forecast_param distribution returns '0'", () => {
        const row = fgToDataRow(makeFG({ forecast_param: null }));
        expect(row[7]).toBe("0");
    });

    test("gender enum passes through verbatim", () => {
        expect(fgToDataRow(makeFG({ gender: "MEN" }))[4]).toBe("MEN");
        expect(fgToDataRow(makeFG({ gender: "WOMEN" }))[4]).toBe("WOMEN");
    });
});

