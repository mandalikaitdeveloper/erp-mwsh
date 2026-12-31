// T49, draft-move-panel T19 (PU2 BR13): the form schema and the converters of the Pisah Priority page.
import { describe, expect, test } from "vitest";
import { RequestSplitPreviewSchema, RequestSplitSchema } from "@erp/shared/purchase/po/split/split.schema";
import { SplitFormSchema, toSplitPreviewRequest, toSplitRequest } from "@/features/purchase/po/split/split-form.schema";

describe("Pisah Priority form", () => {
    test("BR13: kind PRIORITY sends no parts and no keep, and a blank reason is none", () => {
        const form = { expected_version: 3, reason: "  " };
        expect(toSplitPreviewRequest(form)).toEqual({ expected_version: 3, kind: "PRIORITY" });
        expect(toSplitRequest(form)).toEqual({ expected_version: 3, kind: "PRIORITY", reason: null });
    });
    test("the output passes the shared request schemas, and the reason is trimmed", () => {
        const form = { expected_version: 3, reason: " Dua pengiriman " };
        const body = toSplitRequest(form);
        expect(body.reason).toBe("Dua pengiriman");
        expect(RequestSplitSchema.safeParse({ ...body, idempotency_key: "0b9f3a52-2d7f-4a1e-8f3a-0f2f6f6f6f6f" }).success).toBe(true);
        expect(RequestSplitPreviewSchema.safeParse(toSplitPreviewRequest(form)).success).toBe(true);
    });
    test("the reason holds at most 500 characters", () => {
        expect(SplitFormSchema.safeParse({ expected_version: 3, reason: "x".repeat(500) }).success).toBe(true);
        expect(SplitFormSchema.safeParse({ expected_version: 3, reason: "x".repeat(501) }).success).toBe(false);
    });
});
