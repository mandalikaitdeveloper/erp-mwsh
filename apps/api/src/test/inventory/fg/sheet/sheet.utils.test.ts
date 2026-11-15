import { describe, test, expect } from "bun:test";
import { fgToDataRow, type FGWithRelations } from "../../../../modules/application/inventory/fg/sheet/sheet.utils.js";
import { Prisma, type GENDER } from "@prisma/client";

const ID = "550e8400-e29b-41d4-a716-446655440000";
const NOW = new Date();

type Overrides = {
    code?: string;
    name?: string;
    is_others?: boolean;
    gender?: GENDER;
    category?: null;
    category_id?: null;
    size?: null;
    size_id?: null;
    unit?: null;
    unit_id?: null;
    forecast_param?: null;
};

// Item master (T6): the sheet row reads `items` plus the FG role row; `code` here is the SKU (IM1b).
function makeFG(overrides: Overrides = {}): FGWithRelations {
    const forecastParam = overrides.forecast_param === null ? null : {
        fg_id:                            ID,
        z_value:                          new Prisma.Decimal("1.65"),
        lead_time:                        14,
        distribution_percentage:          new Prisma.Decimal("30.5"),
        safety_percentage:                new Prisma.Decimal("15.25"),
        reference_distribution_percentage: null,
        forecast_group_id:                null,
        forecast_role:                    null,
        created_at:                       NOW,
        updated_at:                       NOW,
    };
    return {
        id:          ID,
        sku:         overrides.code ?? "FG-001",
        slug:        "fg-001",
        name:        overrides.name ?? "Test FG",
        status:      "ACTIVE",
        category_id: overrides.category_id === null ? null : 1,
        unit_id:     overrides.unit_id === null ? null : 1,
        is_others:   overrides.is_others ?? false,
        updated_by:  null,
        created_at:  NOW,
        updated_at:  NOW,
        deleted_at:  null,
        category: overrides.category === null ? null : { id: 1, name: "T-Shirt", slug: "t-shirt", created_at: NOW, updated_at: NOW },
        unit:     overrides.unit === null ? null : { id: 1, name: "PCS", slug: "pcs" },
        fg_detail: {
            item_id: ID,
            gender: overrides.gender ?? "UNISEX",
            size_id: overrides.size_id === null ? null : 1,
            description: null,
            removed_at: null,
            created_at: NOW,
            updated_at: NOW,
            size: overrides.size === null ? null : { id: 1, size: 40 },
            forecast_param: forecastParam,
        },
    } as FGWithRelations; // reason: test literal of the Prisma payload; extra Unit columns differ per schema version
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

    test("escapes a formula-like name with a leading apostrophe (SEC-01)", () => {
        expect(fgToDataRow(makeFG({ name: '=IMPORTDATA("x")' }))[2]).toBe('\'=IMPORTDATA("x")');
    });

    test("escapes every formula-like text cell: code, name, category, UOM", () => {
        for (const lead of ["=", "+", "-", "@", "\t", "\r"]) {
            const fg = makeFG({ code: `${lead}code`, name: `${lead}name` });
            const row = fgToDataRow({
                ...fg,
                category: { id: 1, name: `${lead}cat`, slug: "cat", created_at: NOW, updated_at: NOW },
                unit:     { ...fg.unit!, name: `${lead}uom`, slug: "uom" },
            });
            expect([row[0], row[2], row[3], row[6]]).toEqual([`'${lead}code`, `'${lead}name`, `'${lead}cat`, `'${lead}uom`]);
        }
    });

    test("leaves a plain name and the numeric cells unchanged", () => {
        const row = fgToDataRow(makeFG({ name: "Aurora 100", forecast_param: null }));
        expect(row[2]).toBe("Aurora 100");
        expect([row[1], row[5], row[7]]).toEqual(["0", "40", "0"]);
    });

    test("gender enum passes through verbatim", () => {
        expect(fgToDataRow(makeFG({ gender: "MEN" }))[4]).toBe("MEN");
        expect(fgToDataRow(makeFG({ gender: "WOMEN" }))[4]).toBe("WOMEN");
    });
});

