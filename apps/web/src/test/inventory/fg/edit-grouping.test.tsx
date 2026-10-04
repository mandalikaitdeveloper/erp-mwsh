/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Provider, createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";
import type { ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import type { ResponseForecastGroupDTO, ResponseForecastGroupMemberDTO, ResponseForecastGroupSummaryDTO } from "@erp/shared/forecast/settings/group.schema";

const state = vi.hoisted(() => {
    const fg: ResponseFGDTO = { slug: "fg-a", code: "FG-A", name: "Product", gender: "UNISEX", status: "ACTIVE", size: 100, category: "EDP", unit: "PCS", forecast_param: null, forecast_group: null, description: null, is_others: false, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null };
    return {
    first: "11111111-1111-4111-8111-111111111111", second: "22222222-2222-4222-8222-222222222222",
    fg, groups: {} as Record<string, ResponseForecastGroupDTO & Pick<ResponseForecastGroupSummaryDTO, "member_count">>, read: vi.fn(), update: vi.fn(), refreshFG: vi.fn(), refreshGroup: vi.fn(), error: false,
}; });
vi.mock("@tanstack/react-query", async importOriginal => ({ ...await importOriginal<typeof import("@tanstack/react-query")>(), useQueryClient: () => ({ fetchQuery: ({ queryKey }: { queryKey: string[] }) => state.refreshGroup(queryKey[3]).then((result: { data: ResponseForecastGroupDTO }) => result.data) }) }));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useInventoryFG: () => ({ fg: state.fg, isLoading: false, refetch: state.refreshFG }),
    useFormInventoryFG: () => ({ update: { mutateAsync: state.update, isPending: false } }),
}));
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGroups: (params: object) => { state.read(params); return { data: { items: Object.values(state.groups), total: 2 }, isLoading: false, isError: false }; },
    useGroup: (id?: string) => ({ data: id ? state.groups[id] : undefined, isLoading: false, isError: Boolean(id && state.error), refetch: () => state.refreshGroup(id) }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({ EnhancedCreatableCombobox: () => null }));

function mount(perms = ["inventory:fg:write", "forecast:read", "forecast:settings"]) {
    const store = createStore();
    store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: perms, profile: { first_name: "Staff", last_name: null, photo: null } });
    const success = vi.fn();
    const view = render(<Provider store={store}><EditFGBody slug="fg-a" onSuccess={success} /></Provider>);
    return { ...view, success, rerenderForm: () => view.rerender(<Provider store={store}><EditFGBody slug="fg-a" onSuccess={success} /></Provider>) };
}
function choose(label: string, option: string) {
    const trigger = screen.getByRole("combobox", { name: label });
    if (trigger.getAttribute("aria-haspopup") === "dialog") fireEvent.click(trigger);
    else fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: option }));
}
function member(slug: string, code: string, name: string): ResponseForecastGroupMemberDTO {
    return { fg_slug: slug, fg_code: code, fg_name: name, role: "MAIN_BOTTLE", mirror_source_fg_slug: null, reference_distribution_percentage: null, distribution_percentage: 20, safety_percentage: 10, is_forecast_eligible: true };
}
async function save() {
    fireEvent.click(screen.getByRole("button", { name: "Update Produk" }));
    await waitFor(() => expect(state.update).toHaveBeenCalled());
    const call = state.update.mock.calls.at(-1);
    if (!call) throw new Error("Mutation call missing");
    return call[0].body;
}
beforeEach(() => {
    vi.clearAllMocks(); state.error = false;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    HTMLElement.prototype.scrollIntoView = vi.fn(); HTMLElement.prototype.hasPointerCapture = () => false; HTMLElement.prototype.releasePointerCapture = vi.fn();
    state.fg = { slug: "fg-a", code: "FG-A", name: "Product", gender: "UNISEX", status: "ACTIVE", size: 100, category: "EDP", unit: "PCS", forecast_param: null, forecast_group: { id: state.first, name: "Group One", role: "MAIN_BOTTLE" }, description: null, is_others: false, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null };
    state.groups = {
        [state.first]: { id: state.first, name: "Group One", version: 2, member_count: 2, members: [member("fg-a", "FG-A", "Product"), member("source", "SRC", "Source")], totals: { edar: 20, acuan: 20 }, created_at: new Date(), updated_at: new Date(), diagnostics: [] },
        [state.second]: { id: state.second, name: "Group Two", version: 7, member_count: 1, members: [member("other", "OTHER", "Other")], totals: { edar: 20, acuan: 20 }, created_at: new Date(), updated_at: new Date(), diagnostics: [] },
    };
    state.update.mockResolvedValue(state.fg); state.refreshFG.mockImplementation(async () => state.fg); state.refreshGroup.mockImplementation(async (id: string) => ({ data: state.groups[id] }));
});
test.each([["inventory:fg:write"], ["inventory:fg:write", "forecast:read"], ["inventory:fg:write", "forecast:settings"], ["forecast:read", "forecast:settings"]])("permissions %j do not query grouping", async (...perms) => {
    mount(perms); expect(state.read).not.toHaveBeenCalled(); expect((await save()).forecast_group_change).toBeUndefined();
});
test("initial assignment comes from member metadata; ordinary update omits grouping", async () => {
    mount(); expect(screen.getByRole("combobox", { name: "Peran FG" }).textContent).toBe("Main Bottle");
    const body = await save(); expect(body.forecast_group_change).toBeUndefined(); expect(body.forecast_group).toBeUndefined();
});
test("member detail initializes mirror role and source absent from FG membership", async () => {
    state.groups[state.first].members[0].role = "VIAL"; state.groups[state.first].members[0].mirror_source_fg_slug = "source";
    mount(); expect(screen.getByRole("combobox", { name: "Peran FG" }).textContent).toBe("Vial"); expect(screen.getByRole("combobox", { name: "Sumber mirror" }).textContent).toContain("SRC");
    expect((await save()).forecast_group_change).toBeUndefined();
});
test("role and source changes keep current version and exclude self source", async () => {
    mount(); choose("Peran FG", "Vial"); fireEvent.click(screen.getByRole("combobox", { name: "Sumber mirror" }));
    expect(screen.queryByRole("option", { name: "FG-A — Product" })).toBeNull(); fireEvent.click(screen.getByRole("option", { name: "SRC — Source" }));
    expect((await save()).forecast_group_change).toEqual({ current: { id: state.first, version: 2 }, next: { id: state.first, version: 2, role: "VIAL", mirror_source_fg_slug: "source" } });
});
test("move uses distinct source and destination versions", async () => {
    mount(); choose("Grup forecast", "Group Two (1 FG)"); choose("Peran FG", "Atomizer");
    expect((await save()).forecast_group_change).toEqual({ current: { id: state.first, version: 2 }, next: { id: state.second, version: 7, role: "ATOMIZER", mirror_source_fg_slug: null } });
});
test("detach is explicit null", async () => {
    mount(); choose("Grup forecast", "Tanpa grup"); expect((await save()).forecast_group_change).toEqual({ current: { id: state.first, version: 2 }, next: null });
});
test("attach starts from explicit null", async () => {
    state.fg.forecast_group = null; mount(); choose("Grup forecast", "Group Two (1 FG)");
    expect((await save()).forecast_group_change).toEqual({ current: null, next: { id: state.second, version: 7, role: null, mirror_source_fg_slug: null } });
});
test("background refresh preserves product and grouping drafts and captured baseline", async () => {
    const view = mount(); fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Unsaved" } }); choose("Peran FG", "Atomizer");
    state.fg = { ...state.fg, name: "Background" }; state.groups[state.first] = { ...state.groups[state.first], version: 9 }; view.rerenderForm();
    const body = await save(); expect(body.name).toBe("Unsaved"); expect(body.forecast_group_change.current.version).toBe(2); expect(body.forecast_group_change.next.role).toBe("ATOMIZER");
});
test("returning to baseline config omits change despite newer selected version", async () => {
    mount(); choose("Grup forecast", "Group Two (1 FG)"); state.groups[state.first].version = 9; choose("Grup forecast", "Group One (2 FG)"); choose("Peran FG", "Main Bottle");
    expect((await save()).forecast_group_change).toBeUndefined();
});
test("reload rebases grouping versions while preserving normal and grouping drafts", async () => {
    mount(); fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Unsaved" } }); choose("Peran FG", "Atomizer"); state.groups[state.first].version = 5;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grouping" })); await waitFor(() => expect(screen.getByRole("button", { name: "Muat ulang grouping" }).hasAttribute("disabled")).toBe(false));
    const body = await save(); expect(body.name).toBe("Unsaved"); expect(body.forecast_group_change.current.version).toBe(5); expect(body.forecast_group_change.next.version).toBe(5); expect(body.forecast_group_change.next.role).toBe("ATOMIZER");
});
test.each([400, 409])("grouping error %i leaves dialog and draft open", async status => {
    const view = mount(); choose("Peran FG", "Atomizer"); state.update.mockRejectedValueOnce(new ApiClientError(status, "Grup sudah berubah", { details: [{ path: ["forecast_group_change", "next", "version"], message: "Versi kedaluwarsa" }] }));
    await save(); await waitFor(() => expect(screen.getByText(status === 409 ? "Grup sudah berubah" : "Versi kedaluwarsa")).toBeTruthy()); expect(view.success).not.toHaveBeenCalled(); expect(screen.getByRole("combobox", { name: "Peran FG" }).textContent).toBe("Atomizer");
});
test("initial group fetch error supports retry and ordinary saving without grouping", async () => {
    state.error = true; mount(); expect(screen.getByText(/Gagal memuat grouping/)).toBeTruthy(); expect((await save()).forecast_group_change).toBeUndefined();
});
test("reload follows externally moved membership while preserving the requested target", async () => {
    mount(); choose("Peran FG", "Atomizer");
    state.fg.forecast_group = { id: state.second, name: "Group Two", role: "MAIN_BOTTLE" }; state.groups[state.second].members.push(member("fg-a", "FG-A", "Product"));
    state.groups[state.first].members = state.groups[state.first].members.filter(m => m.fg_slug !== "fg-a"); state.groups[state.first].version = 4;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grouping" })); await waitFor(() => expect(screen.getByRole("button", { name: "Muat ulang grouping" }).hasAttribute("disabled")).toBe(false)); expect(state.refreshGroup).toHaveBeenCalledWith(state.second);
    const body = await save(); expect(body.forecast_group_change.current).toEqual({ id: state.second, version: 7 }); expect(body.forecast_group_change.next).toEqual({ id: state.first, version: 4, role: "ATOMIZER", mirror_source_fg_slug: null });
});
test("reload adopts external membership changes when grouping draft was untouched", async () => {
    mount(); fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Unsaved" } });
    state.fg.forecast_group = { id: state.second, name: "Group Two", role: "MAIN_BOTTLE" }; state.groups[state.second].members.push(member("fg-a", "FG-A", "Product"));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grouping" })); await waitFor(() => expect(screen.getByRole("button", { name: "Muat ulang grouping" }).hasAttribute("disabled")).toBe(false));
    expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain("Group Two"); const body = await save(); expect(body.name).toBe("Unsaved"); expect(body.forecast_group_change).toBeUndefined();
});
test("failed reload retains captured baseline and both unsaved drafts", async () => {
    mount(); choose("Peran FG", "Atomizer"); fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Unsaved" } });
    state.groups[state.first].version = 5; state.refreshGroup.mockRejectedValueOnce(new Error("Reload failed"));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grouping" })); await waitFor(() => expect(screen.getByText("Reload failed")).toBeTruthy());
    const body = await save(); expect(body.name).toBe("Unsaved"); expect(body.forecast_group_change.current.version).toBe(2); expect(body.forecast_group_change.next.version).toBe(2);
});
test("save is blocked until grouping reload completes", async () => {
    mount(); choose("Peran FG", "Atomizer");
    let finish: (fg: ResponseFGDTO) => void = () => {};
    state.refreshFG.mockImplementationOnce(() => new Promise<ResponseFGDTO>(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grouping" }));
    expect(screen.getByRole("button", { name: "Update Produk" }).hasAttribute("disabled")).toBe(true);
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Update Produk" }).closest("form")!); });
    expect(state.update).not.toHaveBeenCalled();
    await act(async () => finish(state.fg));
    await waitFor(() => expect(screen.getByRole("button", { name: "Update Produk" }).hasAttribute("disabled")).toBe(false));
    expect((await save()).forecast_group_change.next.role).toBe("ATOMIZER");
});
test("save is blocked during nested group reload and both same-group locks rebase", async () => {
    mount(); choose("Peran FG", "Atomizer");
    let finish: (result: { data: ResponseForecastGroupDTO }) => void = () => {};
    state.refreshGroup.mockImplementationOnce(() => new Promise<{ data: ResponseForecastGroupDTO }>(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang grup" }));
    expect(screen.getByRole("button", { name: "Update Produk" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Muat ulang grouping" }).hasAttribute("disabled")).toBe(true);
    await act(async () => { fireEvent.submit(screen.getByRole("button", { name: "Update Produk" }).closest("form")!); }); expect(state.update).not.toHaveBeenCalled();
    await act(async () => finish({ data: { ...state.groups[state.first], version: 5 } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Update Produk" }).hasAttribute("disabled")).toBe(false));
    const body = await save(); expect(body.forecast_group_change.current.version).toBe(5); expect(body.forecast_group_change.next.version).toBe(5);
});
