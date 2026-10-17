import { describe, expect, test } from "bun:test";
import { FG_STOCK_IMPORT_HEADERS, FGStockImportRowSchema } from "./import.schema.js";

const row = { CODE: "FG-1", LOCATION: "gudang-fg", CONDITION: "GOOD", QTY: "100" };
const issues = (value: unknown): string[] => {
    const result = FGStockImportRowSchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("FG stock import CONDITION column", () => {
    test("the template order is CODE/LOCATION/CONDITION/QTY", () => {
        expect(Object.values(FG_STOCK_IMPORT_HEADERS)).toEqual(["CODE", "LOCATION", "CONDITION", "QTY"]);
    });

    test("accepts GOOD and REJECT", () => {
        expect(FGStockImportRowSchema.parse(row).CONDITION).toBe("GOOD");
        expect(FGStockImportRowSchema.parse({ ...row, CONDITION: "REJECT" }).CONDITION).toBe("REJECT");
    });

    test("rejects HOLD and a missing or unknown CONDITION with a row message", () => {
        const { CONDITION: _condition, ...withoutCondition } = row;
        for (const bad of [{ ...row, CONDITION: "HOLD" }, withoutCondition, { ...row, CONDITION: "" }, { ...row, CONDITION: "BAD" }]) {
            const messages = issues(bad);
            expect(messages.length).toBeGreaterThan(0);
            expect(messages.join(" ")).toContain("CONDITION");
        }
    });

    test("QTY 0 is accepted; negative and fractional QTY are rejected", () => {
        expect(FGStockImportRowSchema.parse({ ...row, QTY: "0" }).QTY).toBe(0);
        expect(issues({ ...row, QTY: "-1" })).toContain("QTY harus >= 0");
        expect(issues({ ...row, QTY: "1.5" })).toContain("QTY harus integer");
    });
});
