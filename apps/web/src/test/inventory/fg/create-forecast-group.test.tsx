/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Provider, createStore } from "jotai";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useFormContext } from "react-hook-form";
import { currentUserAtom } from "@/features/auth/auth.store";
import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";
import { ForecastGroupFields } from "@/features/inventory/fg/components/form/forecast-group-fields";
import { settingsKeys } from "@/features/forecast/settings/settings.queries";
import { ApiClientError } from "@/lib/api";
import type { RequestFGDTO, ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";
import type { ResponseForecastGroupDTO } from "@erp/shared/forecast/settings/group.schema";

const state = vi.hoisted(() => ({ createGroup: vi.fn(), createFG: vi.fn(), updateFG: vi.fn(), mutationRead: vi.fn() }));
const existing: ResponseForecastGroupDTO = {
    id: "11111111-1111-4111-8111-111111111111", name: "Existing", version: 2,
    members: [{ fg_slug: "fg-a", fg_code: "FG_A", fg_name: "Product", role: "MAIN_BOTTLE", reference_distribution_percentage: 20, distribution_percentage: 20, safety_percentage: 0, is_forecast_eligible: true }],
    totals: { edar: 20, acuan: 20 }, diagnostics: [], created_at: new Date(), updated_at: new Date(),
};
const created: ResponseForecastGroupDTO = {
    id: "22222222-2222-4222-8222-222222222222", name: "New group", version: 1,
    members: [], totals: { edar: 0, acuan: 0 }, diagnostics: [], created_at: new Date(), updated_at: new Date(),
};
const fg: ResponseFGDTO = {
    slug: "fg-a", code: "FG_A", name: "Product", gender: "UNISEX", status: "ACTIVE", size: 100,
    category: "EDP", unit: "PCS", forecast_param: null, paired_rm: null,
    forecast_group: { id: existing.id, name: existing.name, role: "MAIN_BOTTLE" },
    description: null, is_others: false, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
};
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useFormSettingsGroup: () => { state.mutationRead(); return { create: { mutateAsync: state.createGroup, isPending: false } }; },
    useGroups: () => ({ data: { items: [{ ...existing, member_count: 1 }], total: 1 }, isLoading: false, isError: false, isFetching: false }),
    useGroup: (id?: string) => {
        const qc = useQueryClient();
        return { data: id ? qc.getQueryData<ResponseForecastGroupDTO>(settingsKeys.group(id)) : undefined, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() };
    },
}));
// The RM pasangan section has its own tests (paired-rm-section.test.tsx).
vi.mock("@/features/inventory/fg/components/form/paired-rm-section", () => ({ PairedRmSection: () => null }));
// The RM Pasangan block of Tambah Produk has its own tests (create-paired-rm.test.tsx).
vi.mock("@/features/inventory/fg/components/form/create-paired-rm-fields", () => ({ CreatePairedRmFields: () => null }));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({ create: { isPending: false, mutateAsync: state.createFG }, update: { isPending: false, mutateAsync: state.updateFG } }),
    useInventoryFG: () => ({ fg, isLoading: false, refetch: async () => fg }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({
    EnhancedCreatableCombobox: ({ name }: { name: string }) => {
        const form = useFormContext<RequestFGDTO>();
        return name === "size" ? <input aria-label="Ukuran fixture" {...form.register("size", { valueAsNumber: true })} /> : null;
    },
}));

function context(perms = ["inventory:fg:write", "forecast:read", "forecast:settings"]) {
    const store = createStore();
    store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: perms, profile: { first_name: "Staff", last_name: null, photo: null } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(settingsKeys.group(existing.id), existing);
    return { store, qc };
}
function mount(mode: "create" | "edit", perms?: string[]) {
    const { store, qc } = context(perms);
    const view = render(<Provider store={store}><QueryClientProvider client={qc}>{mode === "create" ? <CreateFGBody /> : <EditFGBody slug="fg-a" />}</QueryClientProvider></Provider>);
    if (mode === "create") {
        fireEvent.change(screen.getByLabelText(/KODE PRODUK/), { target: { value: "FG_NEW" } });
        fireEvent.change(screen.getByLabelText("Ukuran fixture"), { target: { value: "100" } });
    }
    fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Unsaved product" } });
    return { ...view, qc };
}
function open(name = " New group ") {
    fireEvent.click(screen.getByRole("button", { name: "Buat Grup" }));
    fireEvent.change(screen.getByLabelText("Nama grup baru"), { target: { value: name } });
}
function submitGroup() { fireEvent.click(screen.getByRole("button", { name: "Buat & pilih grup" })); }
function deferred() {
    let resolve!: (value: ResponseForecastGroupDTO) => void;
    const promise = new Promise<ResponseForecastGroupDTO>(done => { resolve = done; });
    return { promise, resolve };
}
beforeEach(() => {
    vi.clearAllMocks(); state.createGroup.mockResolvedValue(created); state.createFG.mockResolvedValue(fg); state.updateFG.mockResolvedValue(fg);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    HTMLElement.prototype.scrollIntoView = vi.fn(); HTMLElement.prototype.hasPointerCapture = () => false; HTMLElement.prototype.releasePointerCapture = vi.fn();
});

test.each(["create", "edit"] as const)("%s creates and selects a new group without losing the product draft", async mode => {
    const view = mount(mode); open(); submitGroup();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain(created.name));
    expect(state.createGroup).toHaveBeenCalledWith({ name: "New group", members: [] });
    expect(view.qc.getQueryData(settingsKeys.group(created.id))).toEqual(created);
    expect(screen.getByLabelText(/NAMA PRODUK/).getAttribute("value")).toBe("Unsaved product");
    fireEvent.click(screen.getByRole("button", { name: mode === "create" ? "Simpan Produk" : "Update Produk" }));
    const mutation = mode === "create" ? state.createFG : state.updateFG;
    await waitFor(() => expect(mutation).toHaveBeenCalledTimes(1));
    const body = mode === "create" ? mutation.mock.calls[0][0] : mutation.mock.calls[0][0].body;
    expect(body.name).toBe("Unsaved product");
    const next = { id: created.id, version: 1, role: null };
    if (mode === "create") expect(body.forecast_group).toEqual(next);
    else expect(body.forecast_group_change).toEqual({ current: { id: existing.id, version: 2 }, next });
});

test.each(["create", "edit"] as const)("%s blocks product submit and duplicate group requests while pending", async mode => {
    const pending = deferred(); state.createGroup.mockReturnValue(pending.promise);
    const view = mount(mode); open(); submitGroup();
    const save = screen.getByRole("button", { name: mode === "create" ? "Simpan Produk" : "Update Produk" });
    expect(save.hasAttribute("disabled")).toBe(true);
    const groupButton = screen.getByRole("button", { name: /Buat & pilih grup|Membuat grup/ });
    fireEvent.click(groupButton);
    const form = save.closest("form"); if (!form) throw new Error("Product form missing");
    await act(async () => { fireEvent.submit(form); });
    expect(state.createGroup).toHaveBeenCalledTimes(1); expect(state.createFG).not.toHaveBeenCalled(); expect(state.updateFG).not.toHaveBeenCalled();
    if (mode === "edit") expect(screen.getByRole("button", { name: "Muat ulang grouping" }).hasAttribute("disabled")).toBe(true);
    await act(async () => { pending.resolve(created); });
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
    expect(view.qc.getQueryData(settingsKeys.group(created.id))).toEqual(created);
});

test("failed creation preserves name, product draft and previous group; retry succeeds", async () => {
    state.createGroup.mockRejectedValueOnce(new ApiClientError(400, "Nama grup sudah dipakai"));
    mount("edit"); open(); submitGroup();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Nama grup sudah dipakai"));
    expect(screen.getByLabelText("Nama grup baru").getAttribute("value")).toBe(" New group ");
    expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain(existing.name);
    expect(screen.getByLabelText(/NAMA PRODUK/).getAttribute("value")).toBe("Unsaved product");
    submitGroup(); await waitFor(() => expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain(created.name));
});

test.each(["   ", "x".repeat(101)])("invalid group name makes no request: %s", async name => {
    mount("create"); open(name); submitGroup();
    expect(await screen.findByRole("alert")).toBeTruthy(); expect(state.createGroup).not.toHaveBeenCalled();
});

test("cancel keeps the current assignment without a request", () => {
    mount("edit"); open();
    fireEvent.click(screen.getByRole("button", { name: "Batal buat grup" }));
    expect(screen.queryByLabelText("Nama grup baru")).toBeNull(); expect(state.createGroup).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain(existing.name);
});

test("Enter creates the group and cancels native product submission", async () => {
    mount("create"); open();
    expect(fireEvent.keyDown(screen.getByLabelText("Nama grup baru"), { key: "Enter" })).toBe(false);
    await waitFor(() => expect(state.createGroup).toHaveBeenCalledTimes(1)); expect(state.createFG).not.toHaveBeenCalled();
});

test.each([["inventory:fg:write", "forecast:read"], ["forecast:read", "forecast:settings"]])("permissions %j cannot create groups", (...perms) => {
    mount("create", perms); expect(screen.queryByRole("button", { name: "Buat Grup" })).toBeNull(); expect(state.mutationRead).not.toHaveBeenCalled();
});

test("PENDING product cannot create groups", () => {
    mount("create"); const status = screen.getByLabelText("STATUS"); fireEvent.click(status);
    fireEvent.click(screen.getByRole("option", { name: "PENDING" }));
    expect(screen.getByRole("button", { name: "Buat Grup" }).hasAttribute("disabled")).toBe(true);
});

test("late create response after unmount does not select a group", async () => {
    const pending = deferred(); state.createGroup.mockReturnValue(pending.promise);
    const { store, qc } = context(); const change = vi.fn();
    const view = render(<Provider store={store}><QueryClientProvider client={qc}><ForecastGroupFields allowCreate value={null} onChange={change} /></QueryClientProvider></Provider>);
    open(); submitGroup(); view.unmount();
    await act(async () => { pending.resolve(created); }); expect(change).not.toHaveBeenCalled();
});

test("shared picker keeps creation opt-in for other callers", () => {
    const { store, qc } = context();
    render(<Provider store={store}><QueryClientProvider client={qc}><ForecastGroupFields value={null} onChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.queryByRole("button", { name: "Buat Grup" })).toBeNull(); expect(state.mutationRead).not.toHaveBeenCalled();
});

test("changing to PENDING after opening creation blocks the new group request", () => {
    mount("create"); open();
    fireEvent.click(screen.getByLabelText("STATUS")); fireEvent.click(screen.getByRole("option", { name: "PENDING" }));
    submitGroup(); expect(state.createGroup).not.toHaveBeenCalled();
});

test("status changed to PENDING during creation does not attach the late created group", async () => {
    const pending = deferred(); state.createGroup.mockReturnValue(pending.promise);
    mount("create"); open(); submitGroup();
    fireEvent.click(screen.getByLabelText("STATUS")); fireEvent.click(screen.getByRole("option", { name: "PENDING" }));
    await act(async () => { pending.resolve(created); });
    expect(screen.getByRole("combobox", { name: "Grup forecast" }).textContent).toContain("Tanpa grup");
    fireEvent.click(screen.getByRole("button", { name: "Simpan Produk" }));
    await waitFor(() => expect(state.createFG).toHaveBeenCalled());
    expect(state.createFG.mock.calls[0][0].forecast_group).toBeUndefined();
});
