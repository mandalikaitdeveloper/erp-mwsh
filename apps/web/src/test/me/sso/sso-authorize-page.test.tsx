/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const hoisted = vi.hoisted(() => ({ mutate: vi.fn(), searchStr: "", leave: vi.fn() }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useLocation: () => hoisted.searchStr,
        Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
    };
});
vi.mock("@/features/me/sso/use.sso", () => ({
    useActionSso: () => ({ authorize: { mutateAsync: hoisted.mutate } }),
    useSsoApps: vi.fn(),
}));
vi.mock("@/features/me/sso/sso.navigation", () => ({ leaveToApp: hoisted.leave }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));

import { SsoAuthorizePage } from "@/features/me/sso/components/sso-authorize-page";

const valid = {
    client_id: "drp", redirect_uri: "https://drp.example/callback", response_type: "code", scope: "openid",
    state: "s1", nonce: "n1", code_challenge: "a".repeat(43), code_challenge_method: "S256",
};
const REDIRECT = "https://drp.example/callback?code=c&state=s1";

beforeEach(() => {
    hoisted.mutate.mockReset();
    hoisted.leave.mockReset();
    hoisted.searchStr = `?${new URLSearchParams(valid).toString()}`;
});
afterEach(() => vi.clearAllMocks());

describe("SsoAuthorizePage", () => {
    test("shows the busy state and sends the query parameters once", async () => {
        hoisted.mutate.mockReturnValue(new Promise(() => undefined));
        render(<SsoAuthorizePage />);

        expect(screen.getByRole("heading", { level: 1, name: "Masuk ke aplikasi" })).toBeTruthy();
        expect(screen.getByText("Mengarahkan ke aplikasi…")).toBeTruthy();
        // The busy state shows no client_id: the server has not accepted it yet (security review finding 1).
        expect(screen.queryByText(/drp/)).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
        await waitFor(() => expect(hoisted.mutate.mock.calls).toEqual([[valid]]));
    });

    test("navigates to redirect_to from the API", async () => {
        hoisted.mutate.mockResolvedValue({ redirect_to: REDIRECT });
        render(<SsoAuthorizePage />);
        await waitFor(() => expect(hoisted.leave.mock.calls).toEqual([[REDIRECT]]));
    });

    test.each([
        ["SSO_ACCESS_DENIED", 403, "Anda tidak punya akses ke drp. Minta admin ERP menambahkan akses ke Jabatan Anda."],
        ["SSO_CLIENT_INACTIVE", 403, "drp sedang tidak aktif di ERP. Hubungi admin ERP."],
        ["SSO_INVALID_REQUEST", 422, "Permintaan login dari aplikasi tidak valid. Hubungi admin aplikasi tersebut."],
    ])("%s shows its message state and never navigates", async (code, status, message) => {
        hoisted.mutate.mockRejectedValue(new ApiClientError(status, "server text", { code }));
        render(<SsoAuthorizePage />);

        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.getByRole("link", { name: "Kembali ke ERP" }).getAttribute("href")).toBe("/");
        expect(screen.queryByText(/Mengarahkan/)).toBeNull();
        expect(hoisted.leave).not.toHaveBeenCalled();
    });

    test("an invalid query shows the invalid request message without a request and without client data", async () => {
        hoisted.searchStr = `?${new URLSearchParams({ ...valid, response_type: "token" }).toString()}`;
        render(<SsoAuthorizePage />);

        expect(await screen.findByText("Permintaan login dari aplikasi tidak valid. Hubungi admin aplikasi tersebut.")).toBeTruthy();
        expect(screen.queryByText(/drp/)).toBeNull();
        expect(hoisted.mutate).not.toHaveBeenCalled();
        expect(hoisted.leave).not.toHaveBeenCalled();
    });

    test("a server outage shows a retry-later message and never navigates", async () => {
        hoisted.mutate.mockRejectedValue(new ApiClientError(503, "down", { code: "SSO_UNAVAILABLE" }));
        render(<SsoAuthorizePage />);

        expect(await screen.findByText("Login ke aplikasi belum bisa diproses. Coba lagi beberapa saat lagi.")).toBeTruthy();
        expect(hoisted.leave).not.toHaveBeenCalled();
    });

    test("refuses to navigate to a non-http redirect_to", async () => {
        hoisted.mutate.mockResolvedValue({ redirect_to: "javascript:alert(1)" });
        render(<SsoAuthorizePage />);

        expect(await screen.findByRole("alert")).toBeTruthy();
        expect(hoisted.leave).not.toHaveBeenCalled();
    });
});
