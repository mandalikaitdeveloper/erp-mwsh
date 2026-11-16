/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({ apps: [] as { code: string; name: string; sso_launch_url: string }[], isLoading: false, isError: false }));
vi.mock("@/features/me/sso/use.sso", () => ({
    useSsoApps: () => state,
    useActionSso: vi.fn(),
}));

import { SsoAppGroup } from "@/features/me/sso/components/sso-app-group";

const drp = { code: "drp", name: "DRP", sso_launch_url: "https://drp.example/" };

beforeEach(() => { state.apps = [drp]; state.isLoading = false; state.isError = false; });
afterEach(cleanup);

describe("SsoAppGroup", () => {
    test("lists each app under the label Aplikasi and opens its launch URL in a new tab without opener", () => {
        render(<SsoAppGroup />);

        expect(screen.getByText("Aplikasi")).toBeTruthy();
        const link = screen.getByRole("link", { name: /DRP/ });
        expect(link.getAttribute("href")).toBe("https://drp.example/");
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")?.split(" ")).toContain("noopener");
    });

    test.each([
        ["the list is empty", { apps: [] }],
        ["the list is loading", { apps: [], isLoading: true }],
        ["the request failed", { apps: [], isError: true }],
    ])("renders nothing when %s", (_name, patch) => {
        Object.assign(state, patch);
        const { container } = render(<SsoAppGroup />);

        expect(container.innerHTML).toBe("");
    });

    test("skips an app whose launch URL is not http or https", () => {
        state.apps = [drp, { code: "bad", name: "Bad", sso_launch_url: "javascript:alert(1)" }];
        render(<SsoAppGroup />);

        expect(screen.queryByRole("link", { name: /Bad/ })).toBeNull();
        expect(screen.getByRole("link", { name: /DRP/ })).toBeTruthy();
    });

    test("collapsed rail keeps the accessible name and hides the label", () => {
        render(<SsoAppGroup collapsed />);

        expect(screen.queryByText("Aplikasi")).toBeNull();
        expect(screen.getByRole("link", { name: "DRP" })).toBeTruthy();
    });
});
