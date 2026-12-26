import { describe, expect, test } from "bun:test";
import { RequestPurchaseOrderDeleteSchema } from "../purchase/po/po.schema.js";
import { normalizedTextLength, withoutControlText } from "./control-text.js";

// R3-F5 (be-approve, CODE review r3): one rule for the delete reason and for the Purchase log labels.
describe("withoutControlText", () => {
  test("removes the C0 and C1 control characters and the line and paragraph separators", () => {
    expect(withoutControlText("a\u0000b\u0007c\u001fd\u007fe\u0085f\u009fg\u2028h\u2029i\nj\tk")).toBe("abcdefghijk");
  });

  test("keeps printable text, spaces, and non-Latin letters", () => {
    expect(withoutControlText("Salah supplier ä 供应商 – 01/2027")).toBe("Salah supplier ä 供应商 – 01/2027");
  });

  test("normalizedTextLength counts what the reason schemas count: control text out, then trim", () => {
    expect(normalizedTextLength(`${"a".repeat(499)}\nb`)).toBe(500);
    expect(normalizedTextLength("  abc \u0085 ")).toBe(3);
    expect(normalizedTextLength("\n\t\u2028")).toBe(0);
  });

  test("is the rule of the delete reason: the schema strips the same characters", () => {
    const text = "Salah\u0085 supplier\u2028 lagi";
    const parsed = RequestPurchaseOrderDeleteSchema.safeParse({ expected_version: 1, reason: text });
    expect(parsed.success && parsed.data.reason).toBe(withoutControlText(text));
  });
});
