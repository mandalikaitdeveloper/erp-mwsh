/** @vitest-environment jsdom */
import { afterEach, describe, expect, test, vi } from "vitest";
import { leaveToApp } from "@/features/me/sso/sso.navigation";

afterEach(() => vi.unstubAllGlobals());

describe("leaveToApp", () => {
    test("replaces the history entry, so Back from the app does not return to the authorize page", () => {
        const replace = vi.fn();
        const assign = vi.fn();
        vi.stubGlobal("location", { replace, assign });
        leaveToApp("https://drp.example/callback?code=c&state=s");

        expect(replace.mock.calls).toEqual([["https://drp.example/callback?code=c&state=s"]]);
        expect(assign).not.toHaveBeenCalled();
    });
});
