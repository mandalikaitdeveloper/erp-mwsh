import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signOffService from "@/features/prodev/sign-off/sign-off.service";

const apiFetchMock = vi.mocked(apiFetch);
const FINGERPRINT = "c".repeat(64);

afterEach(() => vi.resetAllMocks());

describe("prodev sign-off service transport", () => {
    it("reads the view of one Projection with month and year as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({});

        await signOffService.get("12", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/prodev/projections/12/sign-off", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("signs with the fingerprint in the body", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.sign("12", body);

        expect(apiFetchMock.mock.calls).toEqual([["/prodev/projections/12/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes without a fingerprint", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { month: 11, year: 2026 };

        await signOffService.revoke("12", body);

        expect(apiFetchMock.mock.calls).toEqual([["/prodev/projections/12/sign-off/revoke", { method: "POST", json: body }]]);
    });

    it("encodes the Projection id in the path", async () => {
        apiFetchMock.mockResolvedValueOnce({});

        await signOffService.get("a/b", { month: 1, year: 2026 });

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/prodev/projections/a%2Fb/sign-off");
    });
});
