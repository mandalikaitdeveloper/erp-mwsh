import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as rmService from "@/features/forecast/rm/sign-off/sign-off.service";
import * as discontinueService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import * as prodevService from "@/features/prodev/sign-off/sign-off.service";

const apiFetchMock = vi.mocked(apiFetch);
const FINGERPRINT = "a".repeat(64);

const WIRE_VIEW = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: null,
    signed_at: "2026-11-23T03:15:00.000Z",
    approvers: [],
    stage: "DIRILIS",
    approver_sign_off: { signer_name: "Nama C", signature_url: null, signed_at: "2026-11-24T03:00:00.000Z" },
    all_approved: true,
};

afterEach(() => vi.resetAllMocks());

describe("approver sign-off service transport", () => {
    it("RM approver sign posts the unit and the maker fingerprint", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { group: "FFO" as const, month: 11, year: 2026, fingerprint: FINGERPRINT };

        await rmService.signRmApprover(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off/approver", { method: "POST", json: body }]]);
    });
    it("RM approver revoke posts the unit only", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { group: "FFO" as const, month: 11, year: 2026 };

        await rmService.revokeRmApprover(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off/approver/revoke", { method: "POST", json: body }]]);
    });
    it("Discontinue approver sign and revoke use their own paths", async () => {
        apiFetchMock.mockResolvedValue(WIRE_VIEW);

        await discontinueService.signDiscontinueApprover({ month: 11, year: 2026, fingerprint: FINGERPRINT });
        await discontinueService.revokeDiscontinueApprover({ month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/sign-off/approver", { method: "POST", json: { month: 11, year: 2026, fingerprint: FINGERPRINT } }],
            ["/forecast/discontinue/sign-off/approver/revoke", { method: "POST", json: { month: 11, year: 2026 } }],
        ]);
    });
    it("Prodev approver sign and revoke encode the Projection id", async () => {
        apiFetchMock.mockResolvedValue(WIRE_VIEW);

        await prodevService.signApprover("a/b", { month: 11, year: 2026, fingerprint: FINGERPRINT });
        await prodevService.revokeApprover("12", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/prodev/projections/a%2Fb/sign-off/approver", { method: "POST", json: { month: 11, year: 2026, fingerprint: FINGERPRINT } }],
            ["/prodev/projections/12/sign-off/approver/revoke", { method: "POST", json: { month: 11, year: 2026 } }],
        ]);
    });
    it("parses the view with the workflow fields", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        const view = await rmService.signRmApprover({ group: "FFO", month: 11, year: 2026, fingerprint: FINGERPRINT });

        expect(view.stage).toBe("DIRILIS");
        expect(view.approver_sign_off?.signed_at).toEqual(new Date("2026-11-24T03:00:00.000Z"));
    });
});
