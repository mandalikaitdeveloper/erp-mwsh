import { describe, expect, test } from "vitest";
import { RequestRecommendationRejectSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    RecommendationRejectFormSchema,
    toRecommendationRejectRequest,
} from "@/features/forecast/recommendation/recommendation-reject-form.schema";
import { FINGERPRINT, MAKER_ID, UNIT, UNIT_B } from "./fixtures";

const ENTRY_A = { unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID };
const ENTRY_B = { unit: UNIT_B, fingerprint: "b".repeat(64), maker_sign_off_id: "3e2c7f5b-8a9d-4eaf-b0c1-324d5e6f7081" };

describe("reject form schema (FF02, BR13, AC18)", () => {
    test("a blank reason fails with the Indonesian message of the contract", () => {
        const parsed = RecommendationRejectFormSchema.safeParse({ reason: "   " });
        expect(parsed.success).toBe(false);
        expect(parsed.error?.issues.map((issue) => issue.message)).toEqual(["Alasan wajib diisi"]);
    });

    test("a reason of 501 characters fails, 500 passes", () => {
        const long = RecommendationRejectFormSchema.safeParse({ reason: "a".repeat(501) });
        expect(long.error?.issues.map((issue) => issue.message)).toEqual(["Alasan maksimal 500 karakter"]);
        expect(RecommendationRejectFormSchema.safeParse({ reason: "a".repeat(500) }).success).toBe(true);
    });

    test("the form takes only the reason: the units come from the read, never from a field (BR13)", () => {
        expect(Object.keys(RecommendationRejectFormSchema.shape)).toEqual(["reason"]);
    });
});

describe("toRecommendationRejectRequest (FF02)", () => {
    test("builds the contract body from the read units and the trimmed reason, without a key", () => {
        const body = toRecommendationRejectRequest([ENTRY_A, ENTRY_B], { reason: "  Qty terlalu besar  " });
        expect(body).toEqual({ units: [ENTRY_A, ENTRY_B], reason: "Qty terlalu besar" });
        expect(RequestRecommendationRejectSchema.safeParse({ ...body, idempotency_key: "5a4f9d7b-0c1e-4ab2-9d3e-546f708192a3" }).success).toBe(true);
    });

    test("keeps only the three wire fields of each unit", () => {
        const body = toRecommendationRejectRequest([{ ...ENTRY_A, label: "FFO Maret 2027" } as typeof ENTRY_A], { reason: "x" });
        expect(Object.keys(body.units[0]!)).toEqual(["unit", "fingerprint", "maker_sign_off_id"]);
    });
});
