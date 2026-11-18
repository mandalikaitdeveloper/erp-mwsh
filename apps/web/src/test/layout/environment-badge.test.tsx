// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EnvironmentBadge } from "@/components/layout/environment-badge";
import { resolveAppEnv } from "@/lib/app-env";

describe("EnvironmentBadge", () => {
    it("renders a warning badge for staging", () => {
        render(<EnvironmentBadge env={resolveAppEnv({ VITE_APP_ENV: "staging" })} />);
        const badge = screen.getByText("Staging");
        expect(badge.className).toContain("bg-warning");
        expect(badge.className).toContain("text-warning-foreground");
        expect(badge.getAttribute("data-env")).toBe("staging");
    });

    it("renders a dev badge for development", () => {
        render(<EnvironmentBadge env={resolveAppEnv({ VITE_APP_ENV: "development" })} />);
        const badge = screen.getByText("Dev");
        expect(badge.getAttribute("data-env")).toBe("development");
    });

    it("renders nothing in production", () => {
        const { container } = render(
            <EnvironmentBadge env={resolveAppEnv({ VITE_APP_ENV: "production" })} />,
        );
        expect(container.firstChild).toBeNull();
    });
});
