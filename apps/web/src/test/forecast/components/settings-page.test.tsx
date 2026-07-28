/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/forecast/use.forecast", () => ({
    useForecastSetting: () => ({ data: { use_lead_time: false }, isLoading: false }),
    useFormForecastSettings: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));

vi.mock("@/components/ui/card", () => ({
    Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CardContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ui/switch", () => ({
    Switch: ({ id }: { id: string }) => <button role="switch" id={id} aria-label={id} />,
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));

import { ForecastSettingsPage } from "@/features/forecast/components/settings-page";

describe("ForecastSettingsPage RBAC", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
    });

    test("hides the settings switch without forecast:settings", () => {
        render(<ForecastSettingsPage />);

        expect(screen.queryByRole("switch", { name: "use_lead_time" })).toBeNull();
    });

    test("renders the settings switch with forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:settings"]);

        render(<ForecastSettingsPage />);

        expect(screen.getByRole("switch", { name: "use_lead_time" })).toBeTruthy();
    });
});
