import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signOffService from "@/features/prodev/sign-off/sign-off.service";
import { WIRE_WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const apiFetchMock = vi.mocked(apiFetch);
const FINGERPRINT = "c".repeat(64);

const WIRE_VIEW = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/ttd.png",
    signed_at: "2026-11-23T03:15:00.000Z",
    approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: "2026-11-22T03:00:00.000Z" }],
    ...WIRE_WORKFLOW_FIELDS,
};

afterEach(() => vi.resetAllMocks());

describe("prodev sign-off service transport", () => {
    it("reads the view of one Projection with month and year as query params", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        await signOffService.get("12", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/prodev/projections/12/sign-off", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("signs with the fingerprint in the body", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.sign("12", body);

        expect(apiFetchMock.mock.calls).toEqual([["/prodev/projections/12/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes without a fingerprint", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);
        const body = { month: 11, year: 2026 };

        await signOffService.revoke("12", body);

        expect(apiFetchMock.mock.calls).toEqual([["/prodev/projections/12/sign-off/revoke", { method: "POST", json: body }]]);
    });

    it("encodes the Projection id in the path", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        await signOffService.get("a/b", { month: 1, year: 2026 });

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/prodev/projections/a%2Fb/sign-off");
    });
});

describe("sign-off response parsing", () => {
    it("turns the ISO dates of the wire into Date objects", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        const view = await signOffService.get("12", { month: 11, year: 2026 });

        expect(view.signed_at).toEqual(new Date("2026-11-23T03:15:00.000Z"));
        expect(view.approvers[0]?.approved_at).toEqual(new Date("2026-11-22T03:00:00.000Z"));
    });

    it("rejects a response that breaks the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ status: "OTHER" });

        await expect(signOffService.get("12", { month: 11, year: 2026 })).rejects.toThrow();
    });
});
