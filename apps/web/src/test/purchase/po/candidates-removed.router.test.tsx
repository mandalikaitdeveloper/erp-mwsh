/** @vitest-environment jsdom */
// AC20, BR14: the page "Kandidat WO Lama" and its three redirect routes are gone; the router answers not-found.
import { cleanup, render, screen } from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vitest";
import { getRouter } from "@/router";

// The root shell mounts the devtools; they need a browser host that jsdom does not give.
vi.mock("@tanstack/react-devtools", () => ({ TanStackDevtools: () => null }));
vi.mock("@tanstack/react-router-devtools", () => ({ TanStackRouterDevtoolsPanel: () => null }));

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

const OLD_PATHS = [
    "/purchase/candidates",
    "/purchase/candidates/",
    "/purchase/candidates/fragrance",
    "/purchase/candidates/general-local",
    "/purchase/candidates/general-import",
] as const;

it.each(OLD_PATHS)("AC20 renders the not-found page at %s", async (path) => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const router = getRouter();
    router.history.replace(path);
    await router.load();
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: "Halaman tidak ditemukan" })).toBeTruthy();
});
