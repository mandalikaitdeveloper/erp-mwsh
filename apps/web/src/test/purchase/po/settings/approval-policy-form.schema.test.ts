import { describe, expect, test } from "vitest";
import {
    ApprovalPolicyFormSchema,
    approvalModeLabel,
    toApprovalPolicyRequest,
} from "@/features/purchase/po/settings/approval-policy-form.schema";

describe("approval policy form", () => {
    test("a mode with a reason is valid, and the reason is trimmed", () => {
        expect(ApprovalPolicyFormSchema.parse({ mode: "DISABLED", reason: "  Tim kecil  " })).toEqual({ mode: "DISABLED", reason: "Tim kecil" });
    });

    test("a blank reason is refused with the Indonesian message (AC34)", () => {
        const result = ApprovalPolicyFormSchema.safeParse({ mode: "DISABLED", reason: "   " });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Catatan perubahan wajib diisi");
    });

    test("a reason over 500 characters is refused", () => {
        expect(ApprovalPolicyFormSchema.safeParse({ mode: "ENABLED", reason: "x".repeat(501) }).success).toBe(false);
        expect(ApprovalPolicyFormSchema.safeParse({ mode: "ENABLED", reason: "x".repeat(500) }).success).toBe(true);
    });

    test("only the two modes are valid", () => {
        expect(ApprovalPolicyFormSchema.safeParse({ mode: "MAYBE", reason: "x" }).success).toBe(false);
    });

    test("the request carries the boolean mode, the observed revision and the reason", () => {
        expect(toApprovalPolicyRequest({ mode: "ENABLED", reason: "Kembali ke approval" }, "persisted:2")).toEqual({
            po_approval_enabled: true, expected_revision: "persisted:2", reason: "Kembali ke approval",
        });
        expect(toApprovalPolicyRequest({ mode: "DISABLED", reason: "Tim kecil" }, "inherited:enabled").po_approval_enabled).toBe(false);
    });

    test("labels follow the design wording", () => {
        expect(approvalModeLabel(true)).toBe("Aktif");
        expect(approvalModeLabel(false)).toBe("Nonaktif");
    });
});
