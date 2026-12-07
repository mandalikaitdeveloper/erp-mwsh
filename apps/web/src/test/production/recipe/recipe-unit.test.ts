import { describe, expect, it } from "vitest";
import { unitOptionsFor, type ConversionTreeInput } from "@erp/shared/lib/unit-ratio";
import {
    formatDecimalId,
    itemUnitValueText,
    previewInItemUnit,
    selectedUnitOption,
    unitIdFromSelectValue,
    unitSelectValue,
} from "@/features/production/recipe/recipe-unit";

// Fixture of AC86: conversion "Absorb 0.6MM" (base KG): 5000 KG = 150 PACK, 1 PACK = 100 LEMBAR, 1 LEMBAR = 232 PCS KTP, ...
const KG = { id: 1, name: "KG" };
const absorb: ConversionTreeInput = {
    base_unit: KG,
    levels: [
        { parent_unit: KG, parent_quantity: 5000, child_unit: { id: 2, name: "PACK" }, child_quantity: 150 },
        { parent_unit: { id: 2, name: "PACK" }, parent_quantity: 1, child_unit: { id: 3, name: "LEMBAR" }, child_quantity: 100 },
        { parent_unit: { id: 3, name: "LEMBAR" }, parent_quantity: 1, child_unit: { id: 4, name: "PCS KTP" }, child_quantity: 232 },
        { parent_unit: { id: 3, name: "LEMBAR" }, parent_quantity: 1, child_unit: { id: 5, name: "PCS KTL" }, child_quantity: 256 },
    ],
};
const options = unitOptionsFor(KG, absorb);
const PCS_KTP = 4;

describe("recipe line unit preview (BR39, BR43, AC89, AC98)", () => {
    it("shows 0,001437 for 1 PCS KTP (AC86, AC98)", () => {
        expect(previewInItemUnit("1", PCS_KTP, options)).toBe("0,001437");
    });

    it("keeps the exact value for 1000 PCS KTP: 1,436782, not 1000 × 0,001437 (AC89)", () => {
        expect(previewInItemUnit("1000", PCS_KTP, options)).toBe("1,436782");
    });

    it("reads a quantity typed with a decimal comma", () => {
        expect(previewInItemUnit("1,5", PCS_KTP, options)).toBe("0,002155");
    });

    it("groups the thousands of a large value with a dot, without a float step", () => {
        // PACK = 5000 ÷ 150 = 33,33… KG; 100000 PACK = 3333333,333333 KG
        expect(previewInItemUnit("100000", 2, options)).toBe("3.333.333,333333");
    });

    it("shows nothing for the item unit (null unit_id, or the id of the item unit)", () => {
        expect(previewInItemUnit("1", null, options)).toBeNull();
        expect(previewInItemUnit("1", 1, options)).toBeNull();
    });

    it("shows nothing for an empty, invalid, or too small quantity", () => {
        for (const text of ["", "  ", "abc", "1,2,3", "0", "0,0000001"]) {
            expect(previewInItemUnit(text, PCS_KTP, options)).toBeNull();
        }
    });

    it("shows nothing for a quantity above the shared limit, before any bigint step (FS09, API4)", () => {
        // 5000 digits: the shared limit of 1.000.000.000.000 refuses it first, so no huge multiplication runs.
        expect(previewInItemUnit("9".repeat(5000), PCS_KTP, options)).toBeNull();
        expect(previewInItemUnit("1000000000001", PCS_KTP, options)).toBeNull();
    });

    it("shows nothing for a unit that is not in the options", () => {
        expect(previewInItemUnit("1", 99, options)).toBeNull();
    });

    it("shows nothing when the component has no unit options on the wire", () => {
        expect(previewInItemUnit("1", PCS_KTP, [])).toBeNull();
    });
});

describe("recipe line unit select mapping (BR37, BR43)", () => {
    it("selects the item unit, the first option, for a null unit_id", () => {
        expect(selectedUnitOption(options, null)?.name).toBe("KG");
        expect(unitSelectValue(options, null)).toBe("1");
    });

    it("selects the option of a unit_id", () => {
        expect(selectedUnitOption(options, PCS_KTP)?.name).toBe("PCS KTP");
        expect(unitSelectValue(options, PCS_KTP)).toBe("4");
    });

    it("falls back to the item unit for a unit_id that is not in the options", () => {
        expect(selectedUnitOption(options, 99)?.name).toBe("KG");
    });

    it("maps the item unit option to null and another option to its id", () => {
        expect(unitIdFromSelectValue(options, "1")).toBeNull();
        expect(unitIdFromSelectValue(options, "4")).toBe(4);
    });

    it("has no selected option without options", () => {
        expect(selectedUnitOption([], null)).toBeNull();
        expect(unitSelectValue([], null)).toBe("");
    });
});

describe("recipe line value in the item unit (AC86, AC92)", () => {
    const base = { component_unit: "KG", quantity_in_item_unit: "0.001437" };

    it("formats the server value with the item unit name when the line unit differs", () => {
        expect(itemUnitValueText({ ...base, unit_id: 4 })).toBe("0,001437 KG");
    });

    it("shows no second value for the item unit or an old response without unit fields", () => {
        expect(itemUnitValueText({ ...base, unit_id: null })).toBeNull();
        expect(itemUnitValueText({ component_unit: "KG" })).toBeNull();
        expect(itemUnitValueText({ component_unit: "KG", unit_id: 4 })).toBeNull();
    });
});

describe("Indonesian decimal text (BR39)", () => {
    it("writes a decimal comma and groups the whole part", () => {
        expect(formatDecimalId("0.001437")).toBe("0,001437");
        expect(formatDecimalId("1234.5")).toBe("1.234,5");
        expect(formatDecimalId("12")).toBe("12");
        expect(formatDecimalId("0")).toBe("0");
    });
});
