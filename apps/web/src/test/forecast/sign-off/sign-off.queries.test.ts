import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/features/forecast/sign-off/sign-off.service", () => ({
    getRm: vi.fn(),
    getDiscontinue: vi.fn(),
    signRm: vi.fn(),
    revokeRm: vi.fn(),
    signDiscontinue: vi.fn(),
    revokeDiscontinue: vi.fn(),
}));

import * as signOffService from "@/features/forecast/sign-off/sign-off.service";
import { SIGN_OFF_KEY, signOffQueries } from "@/features/forecast/sign-off/sign-off.queries";

afterEach(() => vi.resetAllMocks());

describe("forecast sign-off query factory", () => {
    it("nests the RM key under the feature root and splits it by params", () => {
        const a = signOffQueries.rm({ group: "FFO", month: 11, year: 2026 });
        const b = signOffQueries.rm({ group: "FFO", month: 12, year: 2026 });

        expect(a.queryKey[0]).toBe(SIGN_OFF_KEY);
        expect(a.queryKey).not.toEqual(b.queryKey);
    });

    it("splits the RM and Discontinue keys of the same month", () => {
        const rm = signOffQueries.rm({ group: "FFO", month: 11, year: 2026 });
        const disc = signOffQueries.discontinue({ month: 11, year: 2026 });

        expect(disc.queryKey[0]).toBe(SIGN_OFF_KEY);
        expect(disc.queryKey).not.toEqual(rm.queryKey);
    });

    it("gates a null input with skipToken", () => {
        expect(signOffQueries.rm(null).queryFn).toBe(skipToken);
        expect(signOffQueries.discontinue(null).queryFn).toBe(skipToken);
    });

    it("calls the service with the params", async () => {
        const params = { month: 11, year: 2026 };
        const opts = signOffQueries.discontinue(params);
        const fn = opts.queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");

        await fn({} as never);

        expect(vi.mocked(signOffService.getDiscontinue).mock.calls).toEqual([[params]]);
    });
});
