import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({ getDiscontinue: vi.fn(), signDiscontinue: vi.fn(), revokeDiscontinue: vi.fn() }));

import * as signOffService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import { DISCONTINUE_SIGN_OFF_KEY, discontinueSignOffQueries } from "@/features/forecast/discontinue/sign-off/sign-off.queries";
import { RM_SIGN_OFF_KEY, rmSignOffQueries } from "@/features/forecast/rm/sign-off/sign-off.queries";

afterEach(() => vi.resetAllMocks());

describe("forecast Discontinue sign-off query factory", () => {
    it("nests the key under the feature root and splits it by month", () => {
        const a = discontinueSignOffQueries.view({ month: 11, year: 2026 });
        const b = discontinueSignOffQueries.view({ month: 12, year: 2026 });

        expect(a.queryKey[0]).toBe(DISCONTINUE_SIGN_OFF_KEY);
        expect(a.queryKey).not.toEqual(b.queryKey);
    });

    it("splits the RM and Discontinue roots of the same month", () => {
        const rm = rmSignOffQueries.view({ group: "FFO", month: 11, year: 2026 });
        const disc = discontinueSignOffQueries.view({ month: 11, year: 2026 });

        expect(DISCONTINUE_SIGN_OFF_KEY).not.toBe(RM_SIGN_OFF_KEY);
        expect(disc.queryKey).not.toEqual(rm.queryKey);
    });

    it("gates a null input with skipToken", () => {
        expect(discontinueSignOffQueries.view(null).queryFn).toBe(skipToken);
    });

    it("calls the service with the params", async () => {
        const params = { month: 11, year: 2026 };
        const fn = discontinueSignOffQueries.view(params).queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");

        await fn({} as never);

        expect(vi.mocked(signOffService.getDiscontinue).mock.calls).toEqual([[params]]);
    });
});
