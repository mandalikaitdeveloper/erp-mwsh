/** @vitest-environment jsdom */
import { act, render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const itemOptionsQueryMock = vi.fn();

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useItemOptionsQuery: (...args: unknown[]) => itemOptionsQueryMock(...args),
}));

import { GroupMemberEditor } from "@/features/forecast/settings/components/group-member-editor";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

const itemOptionResult = {
    data: [
        { item_id: "99999999-9999-4999-8999-999999999999", sku: "FG999", name: "New FG", status: "ACTIVE" },
    ],
    meta: { total: 1, page: 1, take: 25, query: {} },
    isLoading: false,
    isError: false,
};

const members: ResponseForecastGroupMemberDTO[] = [
    { item_id: "11111111-1111-4111-8111-111111111111", sku: "FG001", name: "Parfum A", role: "MAIN_BOTTLE", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
    { item_id: "22222222-2222-4222-8222-222222222222", sku: "FG002", name: "Parfum B", role: "VIAL", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
];

function renderEditor(props: Partial<React.ComponentProps<typeof GroupMemberEditor>> = {}) {
    return render(
        <GroupMemberEditor members={members} onChange={() => {}} onAddMember={() => {}} {...props} />,
    );
}

describe("GroupMemberEditor", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:settings",
            "forecast:acuan-manage",
            "forecast:edar-manage",
        ]);
        itemOptionsQueryMock.mockReturnValue(itemOptionResult);
    });

    test("renders member list", () => {
        renderEditor();
        expect(screen.getAllByText("Parfum A").length).toBeGreaterThan(0);
        expect(screen.getByText("Parfum B")).toBeTruthy();
    });

    test("shows totals", () => {
        renderEditor();
        expect(screen.getByText(/Total EDAR/i)).toBeTruthy();
        expect(screen.getByText(/Total ACUAN/i)).toBeTruthy();
    });

    test("shows FG search input", () => {
        renderEditor();
        expect(screen.getByRole("searchbox", { name: /cari finish good/i })).toBeTruthy();
    });

    test("does not expose raw UUIDs", () => {
        renderEditor();
        expect(screen.queryByText("11111111-1111-4111-8111-111111111111")).toBeNull();
        expect(screen.queryByText("22222222-2222-4222-8222-222222222222")).toBeNull();
    });

    test("loads the picker options through the item options hook with the typed search", () => {
        vi.useFakeTimers();
        try {
            renderEditor();
            fireEvent.change(screen.getByPlaceholderText(/cari finish good/i), { target: { value: "new" } });
            act(() => { vi.advanceTimersByTime(600); });
            expect(itemOptionsQueryMock).toHaveBeenLastCalledWith({ page: 1, take: 25, search: "new" });
        } finally {
            vi.useRealTimers();
        }
    });

    test("typing a search shows matching FG options", () => {
        renderEditor();
        const input = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(input, { target: { value: "new" } });
        expect(screen.getByText("New FG")).toBeTruthy();
        expect(screen.getByText("FG999")).toBeTruthy();
    });

    test("clicking Tambah calls onAddMember with the selected FG option", () => {
        const onAddMember = vi.fn();
        renderEditor({ onAddMember });
        const input = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(input, { target: { value: "new" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah/i }));
        expect(onAddMember).toHaveBeenCalledWith({
            item_id: "99999999-9999-4999-8999-999999999999",
            sku: "FG999",
            name: "New FG",
            status: "ACTIVE",
        });
    });

    test("marks an already-added FG option as disabled", () => {
        renderEditor({ members: [...members, { item_id: "99999999-9999-4999-8999-999999999999", sku: "FG999", name: "New FG", role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0, is_forecast_eligible: true }] });
        const input = screen.getByPlaceholderText(/cari finish good/i);
        fireEvent.change(input, { target: { value: "new" } });
        const addButton = screen.getByRole("button", { name: /sudah ada/i });
        expect((addButton as HTMLButtonElement).disabled).toBe(true);
    });

    test("remove calls onChange with the member filtered out", () => {
        const onChange = vi.fn();
        renderEditor({ onChange });
        fireEvent.click(screen.getByRole("button", { name: /hapus parfum a/i }));
        expect(onChange).toHaveBeenCalledWith([members[1]]);
    });

    test("editing ACUAN, EDAR, and SAFETY emits a complete updated member draft", () => {
        const onChange = vi.fn();
        renderEditor({ onChange });

        fireEvent.change(screen.getByLabelText(/ACUAN Parfum A/i), { target: { value: "125" } });
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({
                item_id: "11111111-1111-4111-8111-111111111111",
                role: "MAIN_BOTTLE",
                reference_distribution_percentage: 125,
                distribution_percentage: 50,
                safety_percentage: 20,
            }),
            members[1],
        ]);

        fireEvent.change(screen.getByLabelText(/EDAR Parfum A/i), { target: { value: "80" } });
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({
                item_id: "11111111-1111-4111-8111-111111111111",
                role: "MAIN_BOTTLE",
                reference_distribution_percentage: 50,
                distribution_percentage: 80,
                safety_percentage: 20,
            }),
            members[1],
        ]);

        fireEvent.change(screen.getByLabelText(/SAFETY Parfum A/i), { target: { value: "35" } });
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({
                item_id: "11111111-1111-4111-8111-111111111111",
                role: "MAIN_BOTTLE",
                reference_distribution_percentage: 50,
                distribution_percentage: 50,
                safety_percentage: 35,
            }),
            members[1],
        ]);
    });
});
