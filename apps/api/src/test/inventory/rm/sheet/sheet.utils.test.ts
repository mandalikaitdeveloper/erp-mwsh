import { describe, test, expect } from "bun:test";
import { Prisma } from "@prisma/client";
import type { SupplierSource, SupplierCurrency } from "@prisma/client";
import { pickPreferredSupplier, rmToDataRow } from "../../../../modules/application/inventory/rm/sheet/sheet.utils.js";
import type { RMSheetWithRelations } from "../../../../modules/application/inventory/rm/sheet/sheet.utils.js";

type RMOverrides = {
    barcode?: string;
    name?: string;
    min_stock?: Prisma.Decimal | null;
    is_others?: boolean;
    raw_mat_category?: RMSheetWithRelations["category"];
    raw_mat_categories_id?: number | null;
    unit?: RMSheetWithRelations["unit"];
    supplier_materials?: RMSheetWithRelations["supplier_materials"];
};

// Item master (T6): the sheet row reads `items` plus the RM role row; `barcode` here is the SKU (IM1b).
function makeRM(overrides: RMOverrides = {}): RMSheetWithRelations {
    const now = new Date();
    const id = "550e8400-e29b-41d4-a716-446655440000";
    return {
        id,
        sku:         overrides.barcode ?? "RM-001",
        slug:        "test-rm",
        name:        overrides.name ?? "Test Material",
        status:      "ACTIVE",
        category_id: overrides.raw_mat_categories_id === null ? null : 1,
        unit_id:     1,
        is_others:   overrides.is_others ?? false,
        updated_by:  "user@test.local",
        created_at:  now,
        updated_at:  now,
        deleted_at:  null,
        unit:        overrides.unit !== undefined ? overrides.unit : { id: 1, name: "KG", slug: "kg" },
        category:    overrides.raw_mat_category !== undefined ? overrides.raw_mat_category : { id: 1, name: "Kain", slug: "kain", created_at: now, updated_at: now },
        rm_detail:   { item_id: id, min_stock: overrides.min_stock !== undefined ? overrides.min_stock : new Prisma.Decimal("10"), removed_at: null, created_at: now, updated_at: now },
        supplier_materials: overrides.supplier_materials ?? [],
    } as RMSheetWithRelations; // reason: test literal of the Prisma payload; extra Unit columns differ per schema version
}

function makeSupplierMaterial(overrides: Partial<{
    id: number; supplier_id: number; raw_material_id: string;
    unit_price: Prisma.Decimal; currency: SupplierCurrency; min_buy: Prisma.Decimal | null; lead_time: number | null;
    is_preferred: boolean; created_at: Date; updated_at: Date;
    supplier: { id: number; code: string; name: string; slug: string; currency: SupplierCurrency; source: SupplierSource; country: string | null; addresses: string | null; phone: string | null; is_fragrance: boolean; updated_by: string | null; deleted_at: Date | null; created_at: Date; updated_at: Date };
}> = {}) {
    return {
        id:              1,
        supplier_id:     1,
        raw_material_id: "550e8400-e29b-41d4-a716-446655440000",
        unit_price:      new Prisma.Decimal("50000"),
        currency:        "IDR" as SupplierCurrency,
        min_buy:         new Prisma.Decimal("100"),
        lead_time:       7,
        is_preferred:    false,
        created_at:      new Date(),
        updated_at:      new Date(),
        supplier: {
            id: 1, code: "SUP-001", name: "Supplier A", slug: "supplier-a",
            currency: "IDR" as SupplierCurrency, source: "LOCAL" as SupplierSource,
            country: "Indonesia", addresses: null, phone: null, is_fragrance: false,
            updated_by: null, deleted_at: null, created_at: new Date(), updated_at: new Date(),
        },
        ...overrides,
    };
}

describe("pickPreferredSupplier", () => {
    test("returns is_preferred=true supplier", () => {
        const sm1 = makeSupplierMaterial({ id: 2, is_preferred: false });
        const sm2 = makeSupplierMaterial({ id: 3, is_preferred: true });
        const result = pickPreferredSupplier([sm1, sm2]);
        expect(result?.id).toBe(3);
    });

    test("fallback to smallest id when none is_preferred", () => {
        const sm1 = makeSupplierMaterial({ id: 5, is_preferred: false });
        const sm2 = makeSupplierMaterial({ id: 2, is_preferred: false });
        const result = pickPreferredSupplier([sm1, sm2]);
        expect(result?.id).toBe(2);
    });

    test("returns undefined when list is empty", () => {
        expect(pickPreferredSupplier([])).toBeUndefined();
    });
});

describe("rmToDataRow", () => {
    test("returns 12 values for cols B-M", () => {
        const rm = makeRM({ supplier_materials: [makeSupplierMaterial({ is_preferred: true })] });
        const row = rmToDataRow(rm);
        expect(row).toHaveLength(12);
    });

    test("col B: barcode stringified", () => {
        const row = rmToDataRow(makeRM({ barcode: "RM-XYZ" }));
        expect(row[0]).toBe("RM-XYZ"); // B
    });

    test("col B: the SKU of the item (IM1b: SKU is never empty)", () => {
        const row = rmToDataRow(makeRM());
        expect(row[0]).toBe("RM-001");
    });

    test("S18: a text cell that starts with =, +, -, or @ gets a ' prefix; numbers and fixed values stay", () => {
        const supplier = makeSupplierMaterial({ is_preferred: true });
        const row = rmToDataRow(makeRM({
            barcode: "=HYPERLINK(\"http://x\")",
            name: "+cmd",
            raw_mat_category: { id: 1, name: "-Kategori", slug: "kategori", created_at: new Date(), updated_at: new Date() },
            unit: { id: 1, name: "@unit", slug: "unit" },
            supplier_materials: [{ ...supplier, supplier: { ...supplier.supplier, code: "=SUP" } }],
        }));

        expect(row.slice(0, 5)).toEqual(["'=HYPERLINK(\"http://x\")", "'-Kategori", "'+cmd", "'@unit", "'=SUP"]);
        expect(row[6]).toBe("50000");
        expect(row[10]).toBe("LOCAL");
    });

    test("col C: category name", () => {
        const row = rmToDataRow(makeRM({ raw_mat_category: { id: 1, name: "Benang", slug: "benang", created_at: new Date(), updated_at: new Date() } }));
        expect(row[1]).toBe("Benang"); // C
    });

    test("col C: null category returns empty string", () => {
        const row = rmToDataRow(makeRM({ raw_mat_category: null, raw_mat_categories_id: null }));
        expect(row[1]).toBe("");
    });

    test("col D: material name", () => {
        const row = rmToDataRow(makeRM({ name: "Kain Katun" }));
        expect(row[2]).toBe("Kain Katun"); // D
    });

    test("col E: unit name", () => {
        const row = rmToDataRow(makeRM({ unit: { id: 1, name: "METER", slug: "meter" } }));
        expect(row[3]).toBe("METER"); // E
    });

    test("col E: null unit returns empty string", () => {
        const row = rmToDataRow(makeRM({ unit: null, unit_id: null }));
        expect(row[3]).toBe("");
    });

    test("cols F-L empty when no supplier", () => {
        const row = rmToDataRow(makeRM({ supplier_materials: [] }));
        expect(row[4]).toBe(""); // F: SUPPLIER
        expect(row[5]).toBe(""); // G: CURRENCY
        expect(row[6]).toBe(""); // H: PRICE
        expect(row[7]).toBe(""); // I: MOQ
        expect(row[8]).toBe(""); // J: LEAD TIME
        expect(row[10]).toBe(""); // L: LOCAL/IMPORT
    });

    test("col F: supplier code (not name)", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, supplier: { ...makeSupplierMaterial().supplier, code: "SUP-ABC" } });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[4]).toBe("SUP-ABC"); // F
    });

    test("col G: AC11 link currency, not the supplier currency", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, currency: "USD" as SupplierCurrency, supplier: { ...makeSupplierMaterial().supplier, currency: "IDR" as SupplierCurrency } });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[5]).toBe("USD"); // G
    });

    test("col H: unit_price as string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, unit_price: new Prisma.Decimal("75000") });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[6]).toBe("75000"); // H
    });

    test("col I: min_buy as string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, min_buy: new Prisma.Decimal("200") });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[7]).toBe("200"); // I
    });

    test("col I: null min_buy returns empty string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, min_buy: null });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[7]).toBe(""); // I
    });

    test("col J: lead_time as string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, lead_time: 14 });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[8]).toBe("14"); // J
    });

    test("col J: null lead_time returns empty string", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, lead_time: null });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[8]).toBe(""); // J
    });

    test("col K: min_stock as string", () => {
        const row = rmToDataRow(makeRM({ min_stock: new Prisma.Decimal("50") }));
        expect(row[9]).toBe("50"); // K
    });

    test("col K: null min_stock returns '0'", () => {
        const row = rmToDataRow(makeRM({ min_stock: null }));
        expect(row[9]).toBe("0"); // K
    });

    test("col L: LOCAL verbatim", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, supplier: { ...makeSupplierMaterial().supplier, source: "LOCAL" as SupplierSource } });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[10]).toBe("LOCAL"); // L
    });

    test("col L: IMPORT verbatim", () => {
        const sm = makeSupplierMaterial({ is_preferred: true, supplier: { ...makeSupplierMaterial().supplier, source: "IMPORT" as SupplierSource } });
        const row = rmToDataRow(makeRM({ supplier_materials: [sm] }));
        expect(row[10]).toBe("IMPORT"); // L
    });

    test("col M: OTHERS writes uppercase TRUE or FALSE", () => {
        expect(rmToDataRow(makeRM({ is_others: true }))[11]).toBe("TRUE");
        expect(rmToDataRow(makeRM({ is_others: false }))[11]).toBe("FALSE");
    });
});
