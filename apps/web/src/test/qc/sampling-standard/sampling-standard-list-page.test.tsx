/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryQCSamplingStandardSchema, type QueryQCSamplingStandardDTO, type ResponseQCSamplingStandardListItemDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { SamplingStandardListPage } from "@/features/qc/sampling-standard/components/sampling-standard-list-page";
import { samplingStandardKeys } from "@/features/qc/sampling-standard/sampling-standard.queries";
import * as hooks from "@/features/qc/sampling-standard/use.sampling-standard";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { formatWib } from "@/lib/utils";
import { notificationAtom } from "@/shared/store";

const service = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);
const listPath = "/qc/sampling-standard";
const createLabel = "Buat Versi Baru";
const uncertain = "Status penyimpanan belum pasti";
const empty = "Belum ada standar sampling.";
const maintainer = "Standar sampling diatur oleh pengguna dengan hak Ubah atau Terbitkan Standar Sampling.";
const createBody = { name: "Umum AQL 4,0", aql: 4, default_level: "II" };
const draftConflict = "Draft standar sampling sudah ada.";
const probe = { status: "DRAFT", take: 1 };
const firstPage = { page: 1, take: 25 };
const createdAt = new Date("2026-12-05T02:00:00Z");
const publishedAt = new Date("2026-12-05T06:35:00Z");
const draft: ResponseQCSamplingStandardListItemDTO = {
    slug: "draft-std", name: "Draft", status: "DRAFT", version_number: null, is_default: false, iso_based: false, version: 1,
    document_code: "", revision: "", basis: "", notes: "", default_level: "III", aql: 2.125,
    full_inspection_limit: 2, effective_from: "2026-12-05", created_at: createdAt,
    created_by: "staff@example.test", published_by: null, published_at: null,
};
function version(n: number): typeof draft {
    return { ...draft, slug: "std-" + n, name: "Versi " + n, status: "PUBLISHED", version_number: n, is_default: n === 2,
        document_code: "QC-" + n, revision: "Rev 03", published_by: "lead@example.test", published_at: publishedAt };
}
const reader = { id: "qc", email: draft.created_by, role: "STAFF", status: "ACTIVE" as const,
    permissions: ["qc:sampling-standard:read"], profile: { first_name: "QC", last_name: null, photo: null } };
const manager = { ...reader, permissions: [...reader.permissions, "qc:sampling-standard:write", "qc:sampling-standard:publish"] };
const editor = { ...reader, permissions: [...reader.permissions, "qc:sampling-standard:write"] };
const publisher = { ...reader, permissions: [...reader.permissions, "qc:sampling-standard:publish"] };
const lost = new ApiOutcomeUnknownError("network", new TypeError("Lost response"));
const refusal = (status: number, code: string) => new ApiClientError(status, draftConflict, { code });
let rows: typeof draft[];
let client: QueryClient;
let store: ReturnType<typeof createStore>;
const observeSlot = () => vi.spyOn(hooks, "useSamplingStandardAttemptSlot");
let slots: ReturnType<typeof observeSlot>;
const attempt = () => slots.mock.results.at(-1)?.value.get();
const createButton = () => screen.queryByRole("button", { name: createLabel });
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const rowLinks = () => within(screen.getByRole("table")).getAllByRole("link").map(link => link.textContent);
const secondPage = { page: 2, take: 25 };

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.hasPointerCapture = () => false;
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, manager);
    rows = [version(3), version(2)];
    slots = observeSlot();
    service.create.mockResolvedValue({ ...draft, name: createBody.name, iso_based: true, aql: 4, default_level: "II", ranges: [] });
    service.list.mockImplementation(async ({ page = 1, take = 25, status }: Partial<QueryQCSamplingStandardDTO>) => {
        const filtered = rows.filter(row => !status || row.status === status);
        return { items: filtered.slice((page - 1) * take, page * take), total: filtered.length, page, take, query: { page, take, status } };
    });
});
afterEach(() => { cleanup(); client.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function mount(search = "") {
    const root = createRootRoute();
    const application = createRoute({ getParentRoute: () => root, id: "(application)" });
    const list = createRoute({ getParentRoute: () => application, path: "/qc/sampling-standard/",
        validateSearch: (raw) => QueryQCSamplingStandardSchema.parse(raw),
        component: SamplingStandardListPage,
    });
    const item = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard/$slug", component: () => <p>Halaman versi</p> });
    const history = createMemoryHistory({ initialEntries: [listPath + search] });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([list]), item]), history });
    render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return history;
}
const createDialog = () => screen.getByRole("dialog", { name: createLabel });
const field = (label: string) => within(createDialog()).getByLabelText(label, { exact: false });
async function openCreate() {
    fireEvent.click(await screen.findByRole("button", { name: createLabel }));
    return within(createDialog());
}
async function choose(label: string, option: string) {
    fireEvent.click(field(label));
    fireEvent.click(await screen.findByRole("option", { name: option }));
}
/** Opens "Buat Versi Baru", fills name and AQL 4,0 (level II stays preselected), and clicks "Buat". */
async function submit(name = createBody.name) {
    const dialog = await openCreate();
    fireEvent.change(field("Nama Versi"), { target: { value: name } });
    await choose("Nilai AQL", "4,0");
    fireEvent.click(dialog.getByRole("button", { name: "Buat" }));
}
async function lose() {
    service.create.mockRejectedValueOnce(lost);
    const history = mount();
    await submit();
    await screen.findByText(uncertain);
    return history;
}
async function closeUncertain() {
    click("Tutup");
    const confirm = screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
function expectWrites(count: number) {
    const key: unknown = service.create.mock.calls[0]?.[0].idempotency_key;
    expect(key).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
    expect(service.create.mock.calls).toEqual(Array.from({ length: count }, () => [{ ...createBody, idempotency_key: key }, expect.any(Function)]));
}
function manyVersions() { rows = [draft, ...Array.from({ length: 25 }, (_, i) => version(25 - i))]; }
async function openSelect(label: string) {
    fireEvent.keyDown(await screen.findByRole("combobox", { name: label }), { key: "ArrowDown" });
    return within(await screen.findByRole("listbox"));
}

it.each([["Versi 3", "std-3"], ["Draft", draft.slug]])("T20.3 shows %s as the bold first-column link", async (label, slug) => {
    rows.unshift(draft);
    mount();
    const link = await screen.findByRole("link", { name: label });
    expect(link.className).toContain("font-bold");
    expect(link.getAttribute("href")).toBe(listPath + "/" + slug);
    expect(link.closest("td")?.cellIndex).toBe(0);
});
// The document code, revision and effective date rows proved the old list columns of ../sampling-standard/ui.md.
// The simplify ui.md → Elements → Table row drops them; the column test below proves the new column set.
it.each([["level", "III"], ["AQL", "2,125"], ["published status", "Terbit"], ["publisher", "lead@example.test"], ["publication time", formatWib(publishedAt)]])(
    "T20.3 displays the response %s", async (_field, value) => {
        mount();
        const link = await screen.findByRole("link", { name: "Versi 3" });
        expect(within(link.closest("tr")!).getByText(value)).toBeTruthy();
    },
);
it("T17 shows the Elements columns: name, AQL, level, status, publisher, publication time", async () => {
    mount();
    await screen.findByRole("link", { name: "Versi 3" });
    expect(within(screen.getByRole("table")).getAllByRole("columnheader").map(el => el.textContent))
        .toEqual(["Nama Versi", "Nilai AQL", "Level Inspeksi", "Status", "Diterbitkan oleh", "Waktu Terbit"]);
    expect(screen.queryByText("QC-3")).toBeNull();
});
it("T17 shows an ISO AQL value with one decimal", async () => {
    rows = [{ ...version(3), aql: 4 }];
    mount();
    const link = await screen.findByRole("link", { name: "Versi 3" });
    expect(within(link.closest("tr")!).getByText("4,0")).toBeTruthy();
});
it("T17 AC26 reads Draft, Terbit with Default, Terbit, and Arsip", async () => {
    rows = [draft, version(2), version(1), { ...version(4), name: "Lama", status: "ARCHIVED" }];
    store.set(currentUserAtom, reader);
    mount();
    await screen.findByRole("link", { name: "Lama" });
    const statusOf = (name: string) => {
        const row = screen.getByRole("link", { name }).closest("tr")!;
        return within(row).getAllByRole("cell")[3]?.textContent;
    };
    expect(["Draft", "Versi 2", "Versi 1", "Lama"].map(statusOf)).toEqual(["Draft", "TerbitDefault", "Terbit", "Arsip"]);
});
it.each([["reader", reader, true], ["editor", editor, false], ["publisher", publisher, false], ["Kepala QC", manager, false]] as const)(
    "T17 AC27 the maintainer note under the title shows for the %s=%s", async (_name, who, shown) => {
        store.set(currentUserAtom, who);
        mount();
        await screen.findByRole("link", { name: "Versi 3" });
        expect(Boolean(screen.queryByText(maintainer))).toBe(shown);
    },
);
it("T20.3 shows the Draft status in addition to the version label", async () => {
    rows.unshift(draft);
    mount();
    const link = await screen.findByRole("link", { name: "Draft" });
    expect(within(link.closest("tr")!).getAllByText("Draft")).toHaveLength(2);
});
it("T20.3 marks only the is_default row", async () => {
    mount();
    expect((await screen.findByText("Default")).closest("tr")?.textContent).toContain("Versi 2");
    expect(screen.getAllByText("Default")).toHaveLength(1);
});
// special-test T20 AC11 (BR6): the pill "Default Uji Khusus" sits on the one marked row, also next to "Default" (A6),
// and moves with the mark when the list is read again.
it("T20 AC11 the Default Uji Khusus pill moves from Uji Khusus AQL 1,0 to Kritis AQL 0,65 after a new read", async () => {
    const special = { ...version(3), slug: "uji-khusus", name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" as const, is_special_default: true };
    const kritis = { ...version(4), slug: "kritis", name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2" as const, is_special_default: false };
    rows = [kritis, special, { ...version(2), is_special_default: false }];
    mount();
    const statusOf = async (name: string) => within((await screen.findByRole("link", { name })).closest("tr")!).getAllByRole("cell")[3]?.textContent;
    expect([await statusOf("Kritis AQL 0,65"), await statusOf("Uji Khusus AQL 1,0"), await statusOf("Versi 2")])
        .toEqual(["Terbit", "TerbitDefault Uji Khusus", "TerbitDefault"]);

    rows = [{ ...kritis, is_special_default: true }, { ...special, is_special_default: false }, rows[2]!];
    await act(() => client.invalidateQueries({ queryKey: samplingStandardKeys.all }));

    await waitFor(async () => expect(await statusOf("Kritis AQL 0,65")).toBe("TerbitDefault Uji Khusus"));
    expect(await statusOf("Uji Khusus AQL 1,0")).toBe("Terbit");
    expect(screen.getAllByText("Default Uji Khusus")).toHaveLength(1);
});
it("T20 AC11 a version that is the default and the Default Uji Khusus shows both pills", async () => {
    rows = [{ ...version(2), is_special_default: true }];
    mount();
    const row = (await screen.findByRole("link", { name: "Versi 2" })).closest("tr")!;
    expect(within(row).getAllByRole("cell")[3]?.textContent).toBe("TerbitDefaultDefault Uji Khusus");
});
it("T20.3 keeps the exact response order", async () => {
    rows = [version(2), draft, version(3)];
    mount();
    await screen.findByRole("link", { name: "Draft" });
    expect(rowLinks()).toEqual(["Versi 2", "Draft", "Versi 3"]);
});
it("T20.3 opens the version through its link", async () => {
    const history = mount();
    const link = await screen.findByRole("link", { name: "Versi 3" });
    fireEvent.click(link);
    await waitFor(() => expect(history.location.pathname).toBe(listPath + "/std-3"));
});
it("T20.4 shows 25 rows with the draft then versions 25 through 2", async () => {
    manyVersions();
    mount();
    await screen.findByRole("link", { name: "Draft" });
    expect(rowLinks()).toEqual(["Draft", ...Array.from({ length: 24 }, (_, i) => "Versi " + (25 - i))]);
});
it("T20.4 requests page 2 when Halaman berikutnya is clicked", async () => {
    manyVersions();
    const history = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Halaman berikutnya" }));
    await waitFor(() => expect(service.list.mock.calls).toEqual([[firstPage], [probe], [secondPage]]));
    expect(new URLSearchParams(history.location.search).get("page")).toBe("2");
});
it("T20.4 shows version 1 alone on page 2", async () => {
    manyVersions();
    mount("?page=2&take=25");
    await screen.findByRole("link", { name: "Versi 1" });
    expect(rowLinks()).toEqual(["Versi 1"]);
});
it.each([["Semua status", "DRAFT", undefined], ["Draft", "PUBLISHED", "DRAFT"], ["Terbit", "DRAFT", "PUBLISHED"], ["Arsip", "DRAFT", "ARCHIVED"]] as const)(
    "T20.5 selects %s and requests page 1", async (label, initial, status) => {
        const history = mount("?page=2&take=25&status=" + initial);
        const choices = await openSelect("Status");
        fireEvent.click(choices.getByRole("option", { name: label }));
        const expected = status ? { ...firstPage, status } : firstPage;
        await waitFor(() => expect(service.list.mock.calls).toEqual([[{ ...secondPage, status: initial }], [probe], [expected]]));
        const query = new URLSearchParams(history.location.search);
        expect(query.get("page")).toBe("1");
        expect(query.get("status")).toBe(status ?? null);
    },
);
it("T20.5 shows the filtered draft to a reader", async () => {
    store.set(currentUserAtom, reader);
    rows.unshift(draft);
    mount("?status=DRAFT");
    await screen.findByRole("link", { name: "Draft" });
    expect(rowLinks()).toEqual(["Draft"]);
});
it("T20.6 shows create for a manager after the probe finds no draft", async () => {
    mount();
    expect(await screen.findByRole("button", { name: createLabel })).toBeTruthy();
    expect(service.list.mock.calls).toEqual([[firstPage], [probe]]);
});
it("T20.6 hides create when the probe finds a draft outside the filter", async () => {
    rows.unshift(draft);
    mount("?status=PUBLISHED");
    await screen.findByRole("link", { name: "Versi 3" });
    expect(service.list.mock.calls).toEqual([[{ ...firstPage, status: "PUBLISHED" }], [probe]]);
    expect(createButton()).toBeNull();
});
it("T20.6 restores create after deletion and a new probe", async () => {
    rows.unshift(draft);
    mount();
    await screen.findByRole("link", { name: "Draft" });
    expect(createButton()).toBeNull();
    rows.shift();
    await act(() => client.invalidateQueries({ queryKey: samplingStandardKeys.all }));
    expect(await screen.findByRole("button", { name: createLabel })).toBeTruthy();
});
it("T20.6 hides create for a reader with no draft", async () => {
    store.set(currentUserAtom, reader);
    mount();
    await screen.findByRole("link", { name: "Versi 3" });
    expect(service.list.mock.calls).toEqual([[firstPage]]);
    expect(createButton()).toBeNull();
});
it("T17 AC28 the create dialog has three fields, AQL empty and level II preselected", async () => {
    mount();
    const dialog = await openCreate();
    expect(dialog.getByRole("heading", { name: createLabel })).toBeTruthy();
    expect((field("Nama Versi") as HTMLInputElement).value).toBe("");
    expect(field("Nilai AQL").textContent).toBe("Pilih Nilai AQL");
    expect(field("Level Inspeksi").textContent).toBe("II");
    expect(dialog.getByRole("button", { name: "Buat" }).className).toContain("bg-primary");
    expect(dialog.getByRole("button", { name: "Batal" })).toBeTruthy();
    fireEvent.click(field("Nilai AQL"));
    expect((await screen.findAllByRole("option")).map(el => el.textContent)).toEqual(["0,65", "1,0", "1,5", "2,5", "4,0", "6,5"]);
});
it("T17 the create dialog marks the empty name and AQL value and sends nothing", async () => {
    mount();
    const dialog = await openCreate();
    fireEvent.click(dialog.getByRole("button", { name: "Buat" }));
    expect(await dialog.findByText("Nama versi wajib diisi")).toBeTruthy();
    expect(dialog.getByText("Nilai AQL wajib dipilih")).toBeTruthy();
    expect(service.create).not.toHaveBeenCalled();
});
it("T17 Batal closes the create dialog without a write", async () => {
    mount();
    const dialog = await openCreate();
    fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.create).not.toHaveBeenCalled();
});
it("T17 AC7 a taken name shows Nama versi sudah dipakai at the field and keeps the dialog", async () => {
    service.create.mockRejectedValueOnce(new ApiClientError(409, "Nama versi sudah dipakai", { code: "SAMPLING_STANDARD_NAME_TAKEN" }));
    mount();
    await submit(" umum aql 4,0 ");
    expect(await within(createDialog()).findByText("Nama versi sudah dipakai")).toBeTruthy();
    expect((field("Nama Versi") as HTMLInputElement).readOnly).toBe(false);
    expect(attempt()).toBeNull();
    expect(service.create.mock.calls[0]?.[0]).toMatchObject({ name: "umum aql 4,0" });
});
it("T20.7 AC1 sends one create with the name, AQL 4,0 and level II and disables Buat", async () => {
    service.create.mockImplementation(() => new Promise(() => {}));
    mount();
    await submit();
    expect((await within(createDialog()).findByRole("button", { name: "Membuat..." })).getAttribute("disabled")).not.toBeNull();
    expectWrites(1);
});
it("T20.7 sends the chosen level", async () => {
    mount();
    const dialog = await openCreate();
    fireEvent.change(field("Nama Versi"), { target: { value: "Kritis AQL 1,0" } });
    await choose("Nilai AQL", "1,0");
    await choose("Level Inspeksi", "S4");
    fireEvent.click(dialog.getByRole("button", { name: "Buat" }));
    await waitFor(() => expect(service.create).toHaveBeenCalledOnce());
    expect(service.create.mock.calls[0]?.[0]).toEqual({ name: "Kritis AQL 1,0", aql: 1, default_level: "S4", idempotency_key: expect.any(String) });
});
it("T20.7 opens the returned slug with the create marker only in history state and a toast", async () => {
    const history = mount();
    await submit();
    await screen.findByText("Halaman versi");
    expect(history.location.pathname).toBe(listPath + "/" + draft.slug);
    expect(history.location.search).toBe("");
    expect(history.location.state.samplingStandardCreatedSlug).toBe(draft.slug);
    expect(store.get(notificationAtom).title).toBe("Draft Umum AQL 4,0 dibuat");
});
it("T20.8 keeps the create dialog open, read-only, with the uncertain alert and a resend", async () => {
    await lose();
    const dialog = within(createDialog());
    expect(dialog.getByRole("alert").textContent).toContain(uncertain);
    expect(dialog.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Buat" })).toBeNull();
    expect((field("Nama Versi") as HTMLInputElement).readOnly).toBe(true);
    expect(field("Nilai AQL").getAttribute("disabled")).not.toBeNull();
});
it("T20.8 resends the original key and opens the replayed slug", async () => {
    const history = await lose();
    service.create.mockResolvedValueOnce({ ...draft, replayed: true });
    click("Kirim Ulang");
    await screen.findByText("Halaman versi");
    expectWrites(2);
    expect(history.location.pathname).toBe(listPath + "/" + draft.slug);
    expect(history.location.state.samplingStandardCreatedSlug).toBe(draft.slug);
});
it("T20.8 keeps the dialog attempt when checking discovers a draft", async () => {
    await lose();
    const held = attempt();
    rows.unshift(draft);
    click("Periksa Data");
    await waitFor(() => expect(client.getQueryData(samplingStandardKeys.draftProbe())).toMatchObject({ items: [draft] }));
    expect(service.list.mock.calls).toEqual([[firstPage], [probe], [firstPage], [probe]]);
    expect(screen.queryByRole("button", { name: createLabel, hidden: true })).toBeNull();
    expect(within(screen.getByRole("dialog")).getByText(uncertain)).toBeTruthy();
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload, phase: "uncertain" });
    expectWrites(1);
});
it("T20.8 keeps recovery on the page after a confirmed close", async () => {
    await lose();
    await closeUncertain();
    expect(screen.getByRole("alert").textContent).toContain(uncertain);
    expect(button("Periksa Data")).toBeTruthy();
    expect(button("Kirim Ulang")).toBeTruthy();
});
it("T20.8 checks both reads from the closed dialog without ending the attempt", async () => {
    await lose();
    await closeUncertain();
    const held = attempt();
    rows.unshift(draft);
    click("Periksa Data");
    await screen.findByRole("link", { name: "Draft" });
    expect(service.list.mock.calls).toEqual([[firstPage], [probe], [firstPage], [probe]]);
    expect(createButton()).toBeNull();
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload });
    expectWrites(1);
});
it("T20.8 resends once from the page after the draft appears", async () => {
    await lose();
    rows.unshift(draft);
    click("Periksa Data");
    await closeUncertain();
    await screen.findByRole("link", { name: "Draft" });
    click("Kirim Ulang");
    await screen.findByText("Halaman versi");
    expectWrites(2);
});
it("T20.8 keeps page recovery above a failed list read", async () => {
    await lose();
    await closeUncertain();
    service.list.mockRejectedValue(new Error("offline"));
    click("Periksa Data");
    const error = await screen.findByText("Standar sampling tidak dapat dimuat");
    expect(screen.getByText(uncertain).compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button("Kirim Ulang")).toBeTruthy();
    expectWrites(1);
});
it("T20.8 drops the old key after a scope change and keeps the page notice", async () => {
    await lose();
    act(() => store.set(currentUserAtom, reader));
    await waitFor(() => expect(attempt()).toBeNull());
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expectWrites(1);
});
it("T20.8 create drops the attempt after batched returning grants", async () => {
    await lose();
    act(() => {
        store.set(currentUserAtom, reader);
        store.set(currentUserAtom, manager);
    });
    expect(attempt()).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(uncertain);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expectWrites(1);
});
it.each(["first send", "resend"])("T20.9 confirms a draft conflict on the %s and refreshes the list", async (send) => {
    if (send === "resend") await lose();
    else mount();
    service.create.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_DRAFT_EXISTS"));
    if (send === "resend") click("Kirim Ulang");
    else await submit();
    await screen.findByText(draftConflict);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(draftConflict);
    await waitFor(() => expect(service.list.mock.calls).toEqual([[firstPage], [probe], [firstPage], [probe]]));
    expect(screen.queryByText(uncertain)).toBeNull();
    expect(attempt()).toBeNull();
    expectWrites(send === "resend" ? 2 : 1);
});
it.each([[404, "NOT_FOUND"], [422, "VALIDATION_ERROR"]] as const)("T20.9 retains uncertainty after %i %s on resend", async (status, code) => {
    await lose();
    const held = attempt();
    const error = refusal(status, code);
    service.create.mockRejectedValueOnce(error);
    click("Kirim Ulang");
    await waitFor(() => expect(attempt()?.result?.error).toBe(error));
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload, phase: "uncertain" });
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(button(status === 404 ? "Periksa Akses" : "Periksa Data")).toBeTruthy();
    expect(Boolean(screen.queryByRole("button", { name: "Kirim Ulang" }))).toBe(status === 422);
    expectWrites(2);
});
it.each([["manager", manager, true], ["reader", reader, false]] as const)("T20.10 offers the correct empty state for the %s", async (_role, user, canCreate) => {
    store.set(currentUserAtom, user);
    rows = [];
    mount();
    await screen.findByText(empty);
    const emptyState = within(screen.getByRole("region", { name: "Daftar versi kosong" }));
    expect(Boolean(emptyState.queryByRole("button", { name: createLabel }))).toBe(canCreate);
    expect(Boolean(within(screen.getByRole("banner")).queryByRole("button", { name: createLabel }))).toBe(canCreate);
});
it("T20.10 asks to change the filter when no version matches", async () => {
    mount("?status=DRAFT");
    expect(await screen.findByText("Standar sampling tidak ditemukan")).toBeTruthy();
    expect(screen.getByText("Ubah filter.")).toBeTruthy();
    expect(screen.queryByText(empty)).toBeNull();
});
async function blockResend() {
    await lose();
    await closeUncertain();
    const held = attempt();
    service.create.mockRejectedValueOnce(refusal(403, "FORBIDDEN"));
    click("Kirim Ulang");
    await screen.findByRole("button", { name: "Periksa Akses" });
    return held;
}
it("T20.12 replaces resend with the access check and keeps the key and payload", async () => {
    const held = await blockResend();
    expect(screen.getByRole("alert").textContent).toContain(uncertain);
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload, phase: "uncertain" });
    expectWrites(2);
});
it("T20.12 checks access with one list read and one probe and zero writes", async () => {
    await blockResend();
    click("Periksa Akses");
    await waitFor(() => expect(service.list.mock.calls).toEqual([[firstPage], [probe], [firstPage], [probe]]));
    expectWrites(2);
});
it("T20.13 offers all six page sizes", async () => {
    manyVersions();
    mount("?page=2&take=25");
    const choices = await openSelect("");
    expect(choices.getAllByRole("option").map(el => el.textContent)).toEqual(["10", "25", "50", "100", "250", "500"]);
});
it("T20.13 changes page 2 to page 1 and take 500 in the URL and request", async () => {
    manyVersions();
    const history = mount("?page=2&take=25");
    const choices = await openSelect("");
    fireEvent.click(choices.getByRole("option", { name: "500" }));
    await waitFor(() => expect(service.list.mock.calls).toEqual([[secondPage], [probe], [{ page: 1, take: 500 }]]));
    const query = new URLSearchParams(history.location.search);
    expect([query.get("page"), query.get("take")]).toEqual(["1", "500"]);
});
