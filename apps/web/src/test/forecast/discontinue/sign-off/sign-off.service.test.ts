import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signOffService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import { WIRE_WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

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
    ...WIRE_WORKFLOW_FIELDS,
};

afterEach(() => vi.resetAllMocks());

describe("forecast Discontinue sign-off service transport", () => {
    it("reads the Discontinue view with month and year", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        await signOffService.getDiscontinue({ month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/sign-off", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });
    // D13, BR14: the maker sign and revoke endpoints answer 404, so the service has no call for them.
    it("exports no maker sign or revoke call", () => {
        expect(Object.keys(signOffService)).not.toContain("signDiscontinue");
        expect(Object.keys(signOffService)).not.toContain("revokeDiscontinue");
    });
});

describe("sign-off response parsing", () => {
    it("turns the ISO dates of the wire into Date objects", async () => {
        apiFetchMock.mockResolvedValueOnce(WIRE_VIEW);

        const view = await signOffService.getDiscontinue({ month: 11, year: 2026 });

        expect(view.signed_at).toEqual(new Date("2026-11-23T03:15:00.000Z"));
        expect(view.approvers[0]?.approved_at).toEqual(new Date("2026-11-22T03:00:00.000Z"));
    });

    it("rejects a response that breaks the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ status: "OTHER" });

        await expect(signOffService.getDiscontinue({ month: 11, year: 2026 })).rejects.toThrow();
    });
});
