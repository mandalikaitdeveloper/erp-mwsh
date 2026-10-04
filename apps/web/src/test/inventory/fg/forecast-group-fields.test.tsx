/** @vitest-environment jsdom */
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { RequestForecastGroupAssignmentDTO } from "@erp/shared/forecast/settings/group.schema";
import { Provider, createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { ForecastGroupFields } from "@/features/inventory/fg/components/form/forecast-group-fields";
const fixture = vi.hoisted(() => ({
    first: { id: "11111111-1111-4111-8111-111111111111", name: "Group One", version: 1, member_count: 1 },
    second: { id: "22222222-2222-4222-8222-222222222222", name: "Group Two", version: 3, member_count: 0 },
    refetch: vi.fn(), listRefetch: vi.fn(), mode: "ready", total: 2, read: vi.fn(),
}));
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGroups: (params: { page: number }) => {
        fixture.read(params);
        return { data: { items: fixture.mode === "empty" ? [] : fixture.total > 25 ? [params.page === 1 ? fixture.first : fixture.second] : [fixture.first, fixture.second], total: fixture.total }, isLoading: fixture.mode === "loading", isError: fixture.mode === "error", refetch: fixture.listRefetch };
    },
    useGroup: (id?: string) => ({ data: id ? { ...(id === fixture.first.id ? fixture.first : fixture.second), members: [{ fg_slug: "source", fg_code: "FG_SRC", fg_name: "Source FG" }], totals: { edar: 20, acuan: 20 } } : undefined, refetch: fixture.refetch }),
}));
vi.mock("@/features/inventory/fg/use.fg", () => ({ useFormInventoryFG: () => ({ create: { isPending: false, mutateAsync: vi.fn() } }) }));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
function Wrapper() {
    const [value, setValue] = useState<RequestForecastGroupAssignmentDTO | null>(null);
    return <><ForecastGroupFields value={value} onChange={setValue} /><output aria-label="Assignment">{JSON.stringify(value)}</output></>;
}
function choose(label: string, option: string) {
    const trigger = screen.getByRole("combobox", { name: label });
    if (trigger.getAttribute("aria-haspopup") === "dialog") fireEvent.click(trigger);
    else fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: option }));
}
beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    fixture.mode = "ready"; fixture.total = 2;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());
describe("forecast group assignment", () => {
    test.each([{ perms: ["inventory:fg:write"] }, { perms: ["inventory:fg:write", "forecast:read"] }, { perms: ["inventory:fg:write", "forecast:settings"] }])("Create FG without both grouping permissions never queries Settings %#", ({ perms }) => {
        const store = createStore();
        store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: [...perms], profile: { first_name: "Staff", last_name: null, photo: null } });
        render(<Provider store={store}><CreateFGBody /></Provider>);
        expect(screen.queryByRole("combobox", { name: "Grup forecast" })).toBeNull();
        expect(fixture.read).not.toHaveBeenCalled();
    });
    test("searches groups inside the selection dropdown and preserves selected group", async () => {
        render(<Wrapper />);
        expect(screen.queryByLabelText("Cari grup forecast")).toBeNull();
        fireEvent.click(screen.getByRole("combobox", { name: "Grup forecast" }));
        expect(screen.getByPlaceholderText("Cari...").getAttribute("maxlength")).toBe("100");
        fireEvent.change(screen.getByPlaceholderText("Cari..."), { target: { value: " Group Two " } });
        await waitFor(() => expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ search: " Group Two ", page: 1 })));
        expect(screen.queryByRole("option", { name: "Group One (1 FG)" })).toBeNull();
        fireEvent.click(screen.getByRole("option", { name: "Group Two (0 FG)" }));
        expect(screen.getByLabelText("Assignment").textContent).toContain(fixture.second.id);
        await waitFor(() => expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ search: undefined, page: 1 })));
    });
    test("searches mirror source by FG code in the selection dropdown", () => {
        render(<Wrapper />);
        choose("Grup forecast", "Group One (1 FG)");
        choose("Peran FG", "Mirror");
        fireEvent.click(screen.getByRole("combobox", { name: "Sumber mirror" }));
        fireEvent.change(screen.getByPlaceholderText("Cari..."), { target: { value: "FG_SRC" } });
        fireEvent.click(screen.getByRole("option", { name: "FG_SRC — Source FG" }));
        expect(screen.getByLabelText("Assignment").textContent).toContain('"mirror_source_fg_slug":"source"');
    });
    test("limits pasted group search to the API maximum of 100 characters", async () => {
        render(<Wrapper />);
        fireEvent.click(screen.getByRole("combobox", { name: "Grup forecast" }));
        fireEvent.change(screen.getByPlaceholderText("Cari..."), { target: { value: "x".repeat(101) } });
        await waitFor(() => expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ search: "x".repeat(100), page: 1 })));
        expect(screen.getByPlaceholderText("Cari...").getAttribute("value")).toHaveLength(100);
    });
    test("keeps server search when paging inside the dropdown", async () => {
        fixture.total = 26;
        render(<Wrapper />);
        fireEvent.click(screen.getByRole("combobox", { name: "Grup forecast" }));
        fireEvent.change(screen.getByPlaceholderText("Cari..."), { target: { value: "Group" } });
        await waitFor(() => expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Group", page: 1 })));
        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
        expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Group", page: 2 }));
        expect(screen.getByPlaceholderText("Cari...").getAttribute("value")).toBe("Group");
        fireEvent.click(screen.getByRole("option", { name: "Group Two (0 FG)" }));
        expect(screen.getByLabelText("Assignment").textContent).toContain(fixture.second.id);
    });
    test("pagination preserves selected assignment even outside the current page", () => {
        fixture.total = 26;
        render(<Wrapper />);
        choose("Grup forecast", "Group One (1 FG)");
        choose("Peran FG", "Mirror");
        fireEvent.click(screen.getByRole("combobox", { name: "Grup forecast" }));
        fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
        expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, take: 25 }));
        fireEvent.keyDown(screen.getByPlaceholderText("Cari..."), { key: "Escape" });
        expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain("Group One");
        expect(screen.getByLabelText("Assignment").textContent).toContain('"role":"MIRROR"');
        fireEvent.click(screen.getByRole("combobox", { name: "Grup forecast" }));
        fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
        expect(fixture.read).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    });
    test.each([{ mode: "loading", message: "Memuat daftar grup..." }, { mode: "empty", message: "Tidak ada grup yang cocok." }])("renders $mode state without losing the optional empty selection", ({ mode, message }) => {
        fixture.mode = mode; render(<Wrapper />);
        expect(screen.getByText(message)).toBeTruthy();
        expect(screen.getByLabelText("Assignment").textContent).toBe("null");
    });
    test("query failure offers an explicit retry", () => {
        fixture.mode = "error"; render(<Wrapper />);
        expect(screen.getByRole("alert").textContent).toContain("Gagal memuat daftar grup");
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(fixture.listRefetch).toHaveBeenCalledTimes(1);
    });
    test("changing role clears mirror source; changing group resets role and version", async () => {
        render(<Wrapper />);
        choose("Grup forecast", "Group One (1 FG)");
        choose("Peran FG", "Mirror");
        choose("Sumber mirror", "FG_SRC — Source FG");
        expect(screen.getByLabelText("Assignment").textContent).toContain('"mirror_source_fg_slug":"source"');
        choose("Peran FG", "Independent");
        expect(screen.queryByRole("combobox", { name: "Sumber mirror" })).toBeNull();
        expect(screen.getByLabelText("Assignment").textContent).toContain('"mirror_source_fg_slug":null');
        choose("Grup forecast", "Group Two (0 FG)");
        await waitFor(() => expect(screen.getByLabelText("Assignment").textContent).toBe(JSON.stringify({ id: fixture.second.id, version: 3, role: null, mirror_source_fg_slug: null })));
        choose("Grup forecast", "Tanpa grup");
        expect(screen.getByLabelText("Assignment").textContent).toBe("null");
    });
    test("version changes only on explicit reload", async () => {
        fixture.refetch.mockResolvedValue({ data: { ...fixture.first, version: 2, members: [] } });
        render(<Wrapper />);
        choose("Grup forecast", "Group One (1 FG)");
        expect(screen.getByLabelText("Assignment").textContent).toContain('"version":1');
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang grup" }));
        await waitFor(() => expect(screen.getByLabelText("Assignment").textContent).toContain('"version":2'));
    });
});
