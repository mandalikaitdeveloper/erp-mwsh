import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/features/prodev/sign-off/sign-off.service", () => ({ get: vi.fn(), sign: vi.fn(), revoke: vi.fn() }));

import * as signOffService from "@/features/prodev/sign-off/sign-off.service";
import { PRODEV_SIGN_OFF_KEY, prodevSignOffQueries } from "@/features/prodev/sign-off/sign-off.queries";

afterEach(() => vi.resetAllMocks());

describe("prodev sign-off query factory", () => {
    it("nests the key under the feature root and splits it by Projection and month", () => {
        const a = prodevSignOffQueries.view("12", { month: 11, year: 2026 });
        const b = prodevSignOffQueries.view("13", { month: 11, year: 2026 });
        const c = prodevSignOffQueries.view("12", { month: 12, year: 2026 });

        expect(a.queryKey[0]).toBe(PRODEV_SIGN_OFF_KEY);
        expect(a.queryKey).not.toEqual(b.queryKey);
        expect(a.queryKey).not.toEqual(c.queryKey);
    });

    it("gates a missing id or period with skipToken", () => {
        expect(prodevSignOffQueries.view(null, { month: 11, year: 2026 }).queryFn).toBe(skipToken);
        expect(prodevSignOffQueries.view("12", null).queryFn).toBe(skipToken);
    });

    it("calls the service with the id and the period", async () => {
        const fn = prodevSignOffQueries.view("12", { month: 11, year: 2026 }).queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");

        await fn({} as never);

        expect(vi.mocked(signOffService.get).mock.calls).toEqual([["12", { month: 11, year: 2026 }]]);
    });
});
