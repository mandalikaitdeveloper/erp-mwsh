import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signOffService from "@/features/forecast/sign-off/sign-off.service";

const apiFetchMock = vi.mocked(apiFetch);
const FINGERPRINT = "a".repeat(64);

const WIRE_VIEW = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/ttd.png",
    signed_at: "2026-11-23T03:15:00.000Z",
    approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: "2026-11-22T03:00:00.000Z" }],
};

afterEach(() => vi.resetAllMocks());

describe("forecast sign-off service transport", () => {
    it("reads the RM view with group, month, and year as query params", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        await signOffService.getRm({ group: "FFO", month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/sign-off", { searchParams: { group: "FFO", month: 11, year: 2026 } }],
        ]);
    });

    it("signs the RM unit with the fingerprint in the body", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { group: "FFO" as const, month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.signRm(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes the RM unit without a fingerprint", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { group: "FFO" as const, month: 11, year: 2026 };

        await signOffService.revokeRm(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off/revoke", { method: "POST", json: body }]]);
    });

    it("reads the Discontinue view with month and year", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        await signOffService.getDiscontinue({ month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/sign-off", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("signs the Discontinue unit", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.signDiscontinue(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/discontinue/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes the Discontinue unit", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { month: 11, year: 2026 };

        await signOffService.revokeDiscontinue(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/discontinue/sign-off/revoke", { method: "POST", json: body }]]);
    });
});

describe("sign-off response parsing", () => {
    it("turns the ISO dates of the wire into Date objects", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        const view = await signOffService.getRm({ group: "FFO", month: 11, year: 2026 });

        expect(view.signed_at).toEqual(new Date("2026-11-23T03:15:00.000Z"));
        expect(view.approvers[0]?.approved_at).toEqual(new Date("2026-11-22T03:00:00.000Z"));
    });

    it("rejects a response that breaks the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ status: "OTHER" });

        await expect(signOffService.getRm({ group: "FFO", month: 11, year: 2026 })).rejects.toThrow();
    });
});
