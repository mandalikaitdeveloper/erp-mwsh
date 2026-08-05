/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

import { SettingsSidebar } from "@/features/forecast/settings/components/settings-sidebar";

describe("SettingsSidebar", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["forecast:read"]);
    });

    test("renders all four section labels", () => {
        render(<SettingsSidebar section="global" onSectionChange={() => {}} />);
        expect(screen.getByText("Global & Engine")).toBeTruthy();
        expect(screen.getByText("FG Grouping")).toBeTruthy();
        expect(screen.getByText("Growth Bulanan")).toBeTruthy();
        expect(screen.getByText("Audit History")).toBeTruthy();
    });

    test("highlights the active section", () => {
        render(<SettingsSidebar section="groups" onSectionChange={() => {}} />);
        const activeBtn = screen.getByText("FG Grouping").closest("button");
        expect(activeBtn?.className).toContain("bg-primary/10");
        expect(activeBtn?.getAttribute("aria-current")).toBe("page");
    });

    test("calls onSectionChange when a section is clicked", () => {
        const onChange = vi.fn();
        render(<SettingsSidebar section="global" onSectionChange={onChange} />);
        fireEvent.click(screen.getByText("Growth Bulanan"));
        expect(onChange).toHaveBeenCalledWith("growth");
    });

    test("renders nothing when user lacks forecast:read", () => {
        permissionState.permissions = new Set();
        const { container } = render(<SettingsSidebar section="global" onSectionChange={() => {}} />);
        expect(container.innerHTML).toBe("");
    });

    test("renders sections when user has only forecast:read (no mutation perms)", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<SettingsSidebar section="global" onSectionChange={() => {}} />);
        expect(screen.getByText("Global & Engine")).toBeTruthy();
        expect(screen.getByText("FG Grouping")).toBeTruthy();
    });
});