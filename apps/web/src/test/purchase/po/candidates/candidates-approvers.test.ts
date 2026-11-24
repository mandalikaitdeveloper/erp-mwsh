import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as approversService from "@/features/purchase/po/candidates/candidates-approvers.service";
import { candidatesApproversKeys, candidatesApproversQueries } from "@/features/purchase/po/candidates/candidates-approvers.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";

const apiFetchMock = vi.mocked(apiFetch);
const approver = { email: "c@x.id", name: "Nama C", signature_url: null, approved_at: "2026-11-22T03:00:00.000Z" };

afterEach(() => vi.resetAllMocks());

describe("candidates approvers service transport", () => {
    it.each([
        ["FRAGRANCE", "/purchase/po/candidates/fragrance/approvers"],
        ["LOCAL", "/purchase/po/candidates/general/local/approvers"],
        ["IMPORT", "/purchase/po/candidates/general/import/approvers"],
    ] as const)("reads the %s approvers with month and year", async (category, path) => {
        apiFetchMock.mockResolvedValueOnce({ approvers: [approver], sign_off: { status: "VALID", signer_name: "Nama A", signature_url: null, signed_at: "2026-11-23T03:15:00.000Z" }, approver_sign_off: null, units: [] });

        const result = await approversService.listApprovers(category, { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([[path, { searchParams: { month: 11, year: 2026 } }]]);
        expect(result.approvers).toHaveLength(1);
        expect(result.sign_off).toEqual({ status: "VALID", signer_name: "Nama A", signature_url: null, signed_at: new Date("2026-11-23T03:15:00.000Z") });
        expect(result.approvers[0]?.approved_at).toEqual(new Date("2026-11-22T03:00:00.000Z"));
    });
});

describe("candidates approvers query factory", () => {
    it("splits the key by category and month under the candidates root", () => {
        const a = candidatesApproversQueries.list("FRAGRANCE", { month: 11, year: 2026 });
        const b = candidatesApproversQueries.list("LOCAL", { month: 11, year: 2026 });
        const c = candidatesApproversQueries.list("FRAGRANCE", { month: 12, year: 2026 });

        expect(a.queryKey.slice(0, candidatesKeys.all.length)).toEqual([...candidatesKeys.all]);
        expect(a.queryKey).not.toEqual(b.queryKey);
        expect(a.queryKey).not.toEqual(c.queryKey);
        expect(candidatesApproversKeys.all).toEqual([...candidatesKeys.all, "approvers"]);
    });

    it("calls the service with the category and the period", async () => {
        apiFetchMock.mockResolvedValueOnce({ approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] });
        const fn = candidatesApproversQueries.list("LOCAL", { month: 11, year: 2026 }).queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");

        await fn({} as never);

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/purchase/po/candidates/general/local/approvers");
    });
});
