import { describe, expect, test } from "bun:test";
import { startsWithSpreadsheetFormula } from "./spreadsheet-formula.js";

describe("startsWithSpreadsheetFormula", () => {
  test("flags text that a spreadsheet reads as a formula", () => {
    for (const value of ["=1+1", "+SUM(A1)", "-2+3", "@cmd", "'=x", "\t=1", "\r=1"]) {
      expect(startsWithSpreadsheetFormula(value)).toBe(true);
    }
  });

  test("passes plain text and a value with the sign later in the text", () => {
    for (const value of ["RM-001", "A=B", "kain-katun", "", " =1"]) {
      expect(startsWithSpreadsheetFormula(value)).toBe(false);
    }
  });
});
