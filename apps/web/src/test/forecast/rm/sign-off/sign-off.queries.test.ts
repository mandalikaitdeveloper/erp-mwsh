import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({ getRm: vi.fn(), signRm: vi.fn(), revokeRm: vi.fn() }));

import * as signOffService from "@/features/forecast/rm/sign-off/sign-off.service";
import { RM_SIGN_OFF_KEY, rmSignOffQueries } from "@/features/forecast/rm/sign-off/sign-off.queries";

afterEach(() => vi.resetAllMocks());

describe("forecast RM sign-off query factory", () => {
    it("nests the key under the feature root and splits it by params", () => {
        const a = rmSignOffQueries.view({ group: "FFO", month: 11, year: 2026 });
        const b = rmSignOffQueries.view({ group: "FFO", month: 12, year: 2026 });

        expect(a.queryKey[0]).toBe(RM_SIGN_OFF_KEY);
        expect(a.queryKey).not.toEqual(b.queryKey);
    });

    it("gates a null input with skipToken", () => {
        expect(rmSignOffQueries.view(null).queryFn).toBe(skipToken);
    });

    it("calls the service with the params", async () => {
        const params = { group: "FFO" as const, month: 11, year: 2026 };
        const fn = rmSignOffQueries.view(params).queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");

        await fn({} as never);

        expect(vi.mocked(signOffService.getRm).mock.calls).toEqual([[params]]);
    });
});
