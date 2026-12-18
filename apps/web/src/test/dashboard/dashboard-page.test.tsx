/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// AC37: the Dashboard KPI widgets query FG and RM items only for a holder of the item read permission (S12b: item world).
const state = vi.hoisted(() => ({ perms: new Set<string>(), useQuery: vi.fn() }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => state.perms.has(key) }) }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-query")>()), useQuery: state.useQuery }));

import { PERMISSIONS } from "@/shared/permissions";
import { DashboardPage } from "@/features/dashboard/components/dashboard-page";

beforeEach(() => {
    state.perms = new Set();
    state.useQuery.mockReset();
    state.useQuery.mockReturnValue({ data: { total: 7 }, isLoading: false });
});
afterEach(cleanup);

describe("DashboardPage KPI gating", () => {
    it("shows no access and disables both queries without the read permissions", () => {
        render(<DashboardPage />);
        expect(screen.getAllByText("Anda tidak punya akses")).toHaveLength(2);
        expect(state.useQuery.mock.calls.map(([options]) => options.enabled)).toEqual([false, false]);
    });

    it("enables the FG query only for the item FG read permission", () => {
        state.perms = new Set([PERMISSIONS.item.fgRead]);
        render(<DashboardPage />);
        expect(state.useQuery.mock.calls.map(([options]) => options.enabled)).toEqual([true, false]);
        expect(screen.getByText("SKU finish goods terdaftar")).toBeTruthy();
        expect(screen.getAllByText("Anda tidak punya akses")).toHaveLength(1);
    });

    it("enables the RM query only for the item RM read permission", () => {
        state.perms = new Set([PERMISSIONS.item.rmRead]);
        render(<DashboardPage />);
        expect(state.useQuery.mock.calls.map(([options]) => options.enabled)).toEqual([false, true]);
        expect(screen.getByText("Item raw material terdaftar")).toBeTruthy();
        expect(screen.getAllByText("Anda tidak punya akses")).toHaveLength(1);
    });

    it("ignores the legacy inventory read permissions", () => {
        state.perms = new Set([PERMISSIONS.inventory.fgRead, PERMISSIONS.inventory.rmRead]);
        render(<DashboardPage />);
        expect(state.useQuery.mock.calls.map(([options]) => options.enabled)).toEqual([false, false]);
    });

    it("reads the item FG and RM lists with take 1", () => {
        state.perms = new Set([PERMISSIONS.item.fgRead, PERMISSIONS.item.rmRead]);
        render(<DashboardPage />);
        expect(state.useQuery.mock.calls.map(([options]) => options.queryKey)).toEqual([
            ["item.fg", { take: 1 }],
            ["item.rm", { take: 1 }],
        ]);
    });

    it("enables both queries and shows both counts for a holder of both permissions", () => {
        state.perms = new Set([PERMISSIONS.item.fgRead, PERMISSIONS.item.rmRead]);
        render(<DashboardPage />);
        expect(state.useQuery.mock.calls.map(([options]) => options.enabled)).toEqual([true, true]);
        expect(screen.getByText("SKU finish goods terdaftar")).toBeTruthy();
        expect(screen.getByText("Item raw material terdaftar")).toBeTruthy();
        expect(screen.queryByText("Anda tidak punya akses")).toBeNull();
    });
});
