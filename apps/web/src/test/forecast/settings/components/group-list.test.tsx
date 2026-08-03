/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

import { GroupList } from "@/features/forecast/settings/components/group-list";
import type { ResponseForecastGroupSummaryDTO } from "@erp/shared/forecast/settings/group.schema";

const groups: ResponseForecastGroupSummaryDTO[] = [
    { id: "g-1", name: "Parfum A", is_others: false, version: 1, member_count: 3, warning_count: 1, totals: { edar: 100, acuan: 100 }, updated_at: new Date("2026-08-01") },
    { id: "g-2", name: "Lainnya", is_others: true, version: 2, member_count: 5, warning_count: 0, totals: { edar: 200, acuan: 150 }, updated_at: new Date("2026-08-02") },
];

function renderList(props: Partial<React.ComponentProps<typeof GroupList>> = {}) {
    return render(
        <GroupList
            groups={groups}
            selectedId={null}
            onSelect={() => {}}
            search=""
            onSearchChange={() => {}}
            {...props}
        />,
    );
}

describe("GroupList", () => {
    beforeEach(() => {
        permissionState.permissions = new Set(["forecast:read"]);
    });

    test("renders group names", () => {
        renderList();
        expect(screen.getByText("Parfum A")).toBeTruthy();
        expect(screen.getByText("Lainnya")).toBeTruthy();
    });

    test("renders member count badge", () => {
        renderList();
        expect(screen.getByText(/3 FG/)).toBeTruthy();
        expect(screen.getByText(/5 FG/)).toBeTruthy();
    });

    test("shows warning count when > 0", () => {
        renderList();
        expect(screen.getByText("1")).toBeTruthy();
    });

    test("highlights selected group", () => {
        renderList({ selectedId: "g-1" });
        const selectedBtn = screen.getByText("Parfum A").closest("button");
        expect(selectedBtn?.className).toContain("bg-primary/5");
    });

    test("calls onSelect when a group is clicked", () => {
        const onSelect = vi.fn();
        renderList({ onSelect });
        fireEvent.click(screen.getByText("Parfum A"));
        expect(onSelect).toHaveBeenCalledWith("g-1");
    });

    test("shows controlled search input and forwards changes", () => {
        const onSearchChange = vi.fn();
        renderList({ search: "parfum", onSearchChange });
        const input = screen.getByPlaceholderText(/cari grup/i);
        expect((input as HTMLInputElement).value).toBe("parfum");
        fireEvent.change(input, { target: { value: "lain" } });
        expect(onSearchChange).toHaveBeenCalledWith("lain");
    });

    test("shows is_others badge", () => {
        renderList();
        expect(screen.getByText("Others")).toBeTruthy();
    });

    test("shows empty state when no groups", () => {
        renderList({ groups: [] });
        expect(screen.getByText(/belum ada grup/i)).toBeTruthy();
    });
});
