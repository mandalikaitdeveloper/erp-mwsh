import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import { isApprovalPolicyConflict } from "@/features/purchase/po/po-approval-policy";

const apiFetchMock = vi.mocked(apiFetch);
beforeEach(() => apiFetchMock.mockReset());

describe("approval policy client", () => {
    test("reads GET /purchase/po/settings/approval-policy and validates the revision", async () => {
        apiFetchMock.mockResolvedValueOnce({ po_approval_enabled: true, revision: "inherited:enabled" });
        await expect(poService.getApprovalPolicy()).resolves.toEqual({ po_approval_enabled: true, revision: "inherited:enabled" });
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/settings/approval-policy"]]);
        apiFetchMock.mockResolvedValueOnce({ po_approval_enabled: false, revision: "inherited:enabled" });
        await expect(poService.getApprovalPolicy()).rejects.toThrow();
    });

    test("writes PUT with the observed revision and a trimmed reason", async () => {
        apiFetchMock.mockResolvedValueOnce({ po_approval_enabled: false, revision: "persisted:2" });
        await poService.updateApprovalPolicy({ po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "  Tim kecil  " });
        expect(apiFetchMock.mock.calls).toEqual([[
            "/purchase/po/settings/approval-policy",
            { method: "PUT", json: { po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "Tim kecil" } },
        ]]);
    });

    test("refuses a blank reason before any request", () => {
        expect(() => poService.updateApprovalPolicy({ po_approval_enabled: false, expected_revision: "persisted:1", reason: "   " })).toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("policy query is keyed under the purchase root and always refetches", () => {
        const options = poQueries.approvalPolicy();
        expect(options.queryKey).toEqual(purchasePoKeys.approvalPolicy());
        expect(options.queryKey.slice(0, 1)).toEqual(purchasePoKeys.all);
        expect(options.staleTime).toBe(0);
    });

    test("recognises only the stale policy conflict code", () => {
        const stale = new ApiClientError(409, "stale", { success: false, code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });
        expect(isApprovalPolicyConflict(stale)).toBe(true);
        expect(isApprovalPolicyConflict(new ApiClientError(409, "version", { code: "VERSION_CONFLICT" }))).toBe(false);
        expect(isApprovalPolicyConflict(new ApiClientError(422, "x", { code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" }))).toBe(false);
        expect(isApprovalPolicyConflict(new Error("x"))).toBe(false);
    });

    test("submit forwards the policy revision unchanged", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("stop"));
        const body = { expected_version: 2, idempotency_key: "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f", expected_policy_revision: "persisted:3" };
        await poService.submitPurchaseOrder("po-a", body).catch(() => undefined);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/submit", { method: "POST", json: body, throwOnUnknownOutcome: true, isCurrent: undefined }]]);
    });
});
