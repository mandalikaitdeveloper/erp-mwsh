/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "@/features/auth/components/login-page";
import { brand } from "@/lib/brand";

vi.mock("@/features/auth/components/login-form", () => ({
  LoginForm: ({ next }: { next?: string }) => <form aria-label="login" data-next={next} />,
}));

const callback = "https://tickets.example/api/auth/sso/callback";
const params = new URLSearchParams({
  client_id: "ticketing", redirect_uri: callback, response_type: "code", scope: "openid profile",
  state: "a+b", nonce: "007", code_challenge: "x".repeat(43), code_challenge_method: "S256",
});
const authorize = `/me/sso/authorize?${params}`;

async function renderLogin(next?: string, configured = callback) {
  vi.stubEnv("VITE_TICKETING_REDIRECT_URI", configured);
  const root = createRootRoute();
  const auth = createRoute({ getParentRoute: () => root, id: "(auth)" });
  const login = createRoute({ getParentRoute: () => auth, path: "login", component: LoginPage });
  const url = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([login])]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  render(<RouterProvider router={router} />);
  return screen.findByRole("heading", { level: 1 });
}

afterEach(() => vi.unstubAllEnvs());

describe("SSO login branding", () => {
  it("shows Ticketing and preserves the full return path", async () => {
    const heading = await renderLogin(authorize);
    expect(heading.textContent).toBe("Ticketing");
    expect(heading.classList.contains("uppercase")).toBe(false);
    expect(screen.getByText(/© 2026 Ticketing/).classList.contains("uppercase")).toBe(false);
    expect(screen.queryByText("Premium ERP System")).toBeNull();
    expect(screen.getByText("Silakan masuk untuk membuat dan memantau tiket bantuan IT.")).toBeTruthy();
    expect(screen.getByRole("form").getAttribute("data-next")).toBe(authorize);
  });

  it.each([
    ["direct login", undefined, callback],
    ["another app", authorize.replace("client_id=ticketing", "client_id=other"), callback],
    ["another callback", authorize, callback + "/other"],
    ["missing configuration", authorize, ""],
    ["external path", "https://other.example" + authorize, callback],
    ["incomplete request", "/me/sso/authorize?client_id=ticketing", callback],
    ["duplicate parameter", authorize + "&client_id=ticketing", callback],
  ] as const)("keeps the deployment branding for %s", async (_, next, configured) => {
    const heading = await renderLogin(next, configured);
    expect(heading.textContent).toBe(brand.name);
    expect(screen.getByText("Premium ERP System")).toBeTruthy();
    expect(screen.getByText("Silakan masuk untuk mengelola operasional bisnis Anda")).toBeTruthy();
  });
});
