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

const fgOptionsQueryMock = vi.fn();

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useFgOptionsQuery: (...args: unknown[]) => fgOptionsQueryMock(...args),
}));

import { GroupMemberEditor } from "@/features/forecast/settings/components/group-member-editor";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

const fgOptionResult = {
    data: [
        { fg_slug: "fg-new", fg_code: "FG999", fg_name: "New FG", status: "ACTIVE" },
    ],
    meta: { total: 1, page: 1, take: 25, query: {} },
    isLoading: false,
    isError: false,
};

const members: ResponseForecastGroupMemberDTO[] = [
    { fg_slug: "fg-1", fg_code: "FG001", fg_name: "Parfum A", role: "MAIN_BOTTLE", mirror_source_fg_slug: null, reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
    { fg_slug: "fg-2", fg_code: "FG002", fg_name: "Parfum B", role: "VIAL", mirror_source_fg_slug: "fg-1", reference_distribution_percentage: 50, distribution_percentage: 50, safety_percentage: 20, is_forecast_eligible: true },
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
        fgOptionsQueryMock.mockReturnValue(fgOptionResult);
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
        expect(screen.queryByText("fg-1")).toBeNull();
        expect(screen.queryByText("fg-2")).toBeNull();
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
            fg_slug: "fg-new",
            fg_code: "FG999",
            fg_name: "New FG",
            status: "ACTIVE",
        });
    });

    test("marks an already-added FG option as disabled", () => {
        renderEditor({ members: [...members, { fg_slug: "fg-new", fg_code: "FG999", fg_name: "New FG", role: null, mirror_source_fg_slug: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0, is_forecast_eligible: true }] });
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
                fg_slug: "fg-1",
                role: "MAIN_BOTTLE",
                mirror_source_fg_slug: null,
                reference_distribution_percentage: 125,
                distribution_percentage: 50,
                safety_percentage: 20,
            }),
            members[1],
        ]);

        fireEvent.change(screen.getByLabelText(/EDAR Parfum A/i), { target: { value: "80" } });
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({
                fg_slug: "fg-1",
                role: "MAIN_BOTTLE",
                mirror_source_fg_slug: null,
                reference_distribution_percentage: 50,
                distribution_percentage: 80,
                safety_percentage: 20,
            }),
            members[1],
        ]);

        fireEvent.change(screen.getByLabelText(/SAFETY Parfum A/i), { target: { value: "35" } });
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({
                fg_slug: "fg-1",
                role: "MAIN_BOTTLE",
                mirror_source_fg_slug: null,
                reference_distribution_percentage: 50,
                distribution_percentage: 50,
                safety_percentage: 35,
            }),
            members[1],
        ]);
    });
});
