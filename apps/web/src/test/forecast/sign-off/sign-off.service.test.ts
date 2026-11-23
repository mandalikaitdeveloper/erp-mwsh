import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signOffService from "@/features/forecast/sign-off/sign-off.service";

const apiFetchMock = vi.mocked(apiFetch);
const FINGERPRINT = "a".repeat(64);

afterEach(() => vi.resetAllMocks());

describe("forecast sign-off service transport", () => {
    it("reads the RM view with group, month, and year as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({});

        await signOffService.getRm({ group: "FFO", month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/sign-off", { searchParams: { group: "FFO", month: 11, year: 2026 } }],
        ]);
    });

    it("signs the RM unit with the fingerprint in the body", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { group: "FFO" as const, month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.signRm(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes the RM unit without a fingerprint", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { group: "FFO" as const, month: 11, year: 2026 };

        await signOffService.revokeRm(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/sign-off/revoke", { method: "POST", json: body }]]);
    });

    it("reads the Discontinue view with month and year", async () => {
        apiFetchMock.mockResolvedValueOnce({});

        await signOffService.getDiscontinue({ month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/sign-off", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("signs the Discontinue unit", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { month: 11, year: 2026, fingerprint: FINGERPRINT };

        await signOffService.signDiscontinue(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/discontinue/sign-off", { method: "POST", json: body }]]);
    });

    it("revokes the Discontinue unit", async () => {
        apiFetchMock.mockResolvedValueOnce({});
        const body = { month: 11, year: 2026 };

        await signOffService.revokeDiscontinue(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/discontinue/sign-off/revoke", { method: "POST", json: body }]]);
    });
});
