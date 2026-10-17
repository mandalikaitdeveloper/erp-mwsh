import { describe, expect, test } from "bun:test";
import { RM_STOCK_IMPORT_HEADERS, RMStockImportRowSchema } from "./import.schema.js";

const row = { BARCODE: "RM-A", LOCATION: "gudang-rm", CONDITION: "GOOD", QTY: "100" };
const issues = (value: unknown): string[] => {
    const result = RMStockImportRowSchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("RM stock import CONDITION column", () => {
    test("the template order is BARCODE/LOCATION/CONDITION/QTY", () => {
        expect(Object.values(RM_STOCK_IMPORT_HEADERS)).toEqual(["BARCODE", "LOCATION", "CONDITION", "QTY"]);
    });

    test("accepts GOOD, HOLD, and REJECT", () => {
        for (const condition of ["GOOD", "HOLD", "REJECT"] as const) {
            expect(RMStockImportRowSchema.parse({ ...row, CONDITION: condition }).CONDITION).toBe(condition);
        }
    });

    test("rejects a missing, empty, or unknown CONDITION with a row message", () => {
        const { CONDITION: _condition, ...withoutCondition } = row;
        for (const bad of [withoutCondition, { ...row, CONDITION: "" }, { ...row, CONDITION: "DAMAGED" }, { ...row, CONDITION: "good" }]) {
            const messages = issues(bad);
            expect(messages.length).toBeGreaterThan(0);
            expect(messages.join(" ")).toContain("CONDITION");
        }
    });

    test("QTY 0 sets the condition balance to zero; negative QTY is rejected", () => {
        expect(RMStockImportRowSchema.parse({ ...row, QTY: "0" }).QTY).toBe(0);
        expect(RMStockImportRowSchema.parse({ ...row, QTY: "1,250.50" }).QTY).toBe(1250.5);
        expect(issues({ ...row, QTY: "-1" })).toContain("QTY harus >= 0");
    });

    test("QTY keeps at most two decimals and requires a number", () => {
        expect(issues({ ...row, QTY: "1.255" }).length).toBeGreaterThan(0);
        expect(issues({ ...row, QTY: "" }).length).toBeGreaterThan(0);
        expect(issues({ ...row, QTY: "abc" }).length).toBeGreaterThan(0);
    });
});
