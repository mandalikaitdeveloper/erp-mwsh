import { describe, expect, test } from "bun:test";
import { RequestFGSchema } from "./fg.schema.js";
import { FGImportRowSchema } from "./import/import.schema.js";
import { FGIssuanceImportRowSchema } from "./issuance/import/import.schema.js";

const forbiddenPrefixes = ["'FG-001", "=1+1", "+SUM(A1:A2)", "-1+1", "@cmd", "\t=1+1", "\r=1+1"];

describe("FG code spreadsheet safety", () => {
  test.each(forbiddenPrefixes)("RequestFGSchema rejects %s", (code) => {
    expect(RequestFGSchema.safeParse({ code, name: "Test FG", size: 1 }).success).toBe(false);
  });

  test.each(forbiddenPrefixes)("FGImportRowSchema rejects %s", (code) => {
    expect(FGImportRowSchema.safeParse({
      CODE: code,
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: 1,
    }).success).toBe(false);
  });

  test.each(forbiddenPrefixes)("FGIssuanceImportRowSchema rejects %s", (code) => {
    expect(FGIssuanceImportRowSchema.safeParse({ CODE: code, QTY: 1 }).success).toBe(false);
  });
});
