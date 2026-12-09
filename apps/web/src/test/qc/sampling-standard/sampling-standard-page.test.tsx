/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";
import { samplingStandardKeys } from "@/features/qc/sampling-standard/sampling-standard.queries";
import * as hooks from "@/features/qc/sampling-standard/use.sampling-standard";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { formatWib } from "@/lib/utils";
import { errorAtom, notificationAtom } from "@/shared/store";

const service = vi.hoisted(() => ({ detail: vi.fn(), publish: vi.fn(), remove: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);
const slug = "standard-1";
const versionPath = "/qc/sampling-standard/" + slug;
const bounds = [8, 15, 25, 50, 90, 150, 280, 500, 1200, 3200, 10000, 35000, 150000, 500000, null];
const draft: ResponseQCSamplingStandardDTO = {
    slug, name: "Draft", status: "DRAFT", version_number: null, version: 3, is_default: false, iso_based: false,
    effective_from: "2026-12-05", default_level: "III", aql: 2.125, full_inspection_limit: 3,
    document_code: "", revision: "", basis: "ISO 2859", notes: "Inspeksi awal",
    created_at: new Date("2026-12-02T03:45:00Z"), created_by: "staff@example.test",
    published_at: null, published_by: null,
    ranges: bounds.map((lot_max, i) => ({
        lot_min: i === 0 ? 2 : Number(bounds[i - 1]) + 1, lot_max,
        cells: [...QCInspectionLevel].reverse().map((level) => ({
            level, ...(lot_max === 10000 && level === "III" ? { sample_size: 315, ac: 21, re: 22 } : { sample_size: 20, ac: 1, re: 2 }),
            iso_sample_size: null, iso_ac: null, is_corrected: null,
        })),
    })),
};
const published: ResponseQCSamplingStandardDTO = {
    ...draft, version: 4, version_number: 1, status: "PUBLISHED", is_default: true,
    document_code: "IK.QC.01.01", revision: "Rev 00",
    published_at: new Date("2026-12-05T02:30:00Z"), published_by: "kepala@example.test",
};
const manager = {
    id: "staff", role: "STAFF" as const, status: "ACTIVE" as const, email: draft.created_by,
    permissions: ["qc:incoming:read", "qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"], profile: { first_name: "QC", last_name: null, photo: null },
};
const refusal = (status: number, code: string) => new ApiClientError(status, "Permintaan ditolak.", {
    code, details: [{ path: "document_code", message: "Kode dokumen wajib diisi." }],
});
const lost = new ApiOutcomeUnknownError("network", new TypeError("Connection lost"));
const saved = "Standar sampling tersimpan. Data terbaru gagal dimuat.";
const uncertain = "Status penyimpanan belum pasti";
const stale = "Draft sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.";
const otherSession = "Draft ini sudah diterbitkan di sesi lain.";
const past = "Standar tidak dapat diterbitkan. Tanggal berlaku sudah lewat. Ubah tanggal berlaku.";
const publishToast = "Standar sampling versi 1 diterbitkan";
const listRoute = { to: "/qc/sampling-standard", search: { page: 1, take: 25 } };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
let client: QueryClient;
let store: ReturnType<typeof createStore>;
let history: ReturnType<typeof createMemoryHistory>;
function pageRouter() {
    const root = createRootRoute();
    const list = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard" });
    const detail = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard/$slug",
        component: () => <SamplingStandardPage slug={slug} />,
    });
    return createRouter({ routeTree: root.addChildren([list, detail]), history });
}
function observeNavigation(router: ReturnType<typeof pageRouter>) {
    return vi.spyOn(router, "navigate");
}
let navigate: ReturnType<typeof observeNavigation>;
const observeSlot = () => vi.spyOn(hooks, "useSamplingStandardAttemptSlot");
let slots: ReturnType<typeof observeSlot>;
const attempt = () => slots.mock.results.at(-1)?.value.get();

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, manager);
    history = createMemoryHistory({ initialEntries: [versionPath] });
    vi.resetAllMocks();
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    slots = observeSlot();
    service.detail.mockResolvedValue(draft);
    service.publish.mockResolvedValue(published);
    service.remove.mockResolvedValue(draft);
});
afterEach(() => { cleanup(); client.clear(); vi.restoreAllMocks(); });

async function mount() {
    const router = pageRouter();
    await router.load();
    navigate = observeNavigation(router);
    return render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
}
function markCreated(href = versionPath) {
    history.push(href, { samplingStandardCreatedSlug: slug, source: "list" });
}
async function load(version = draft) {
    service.detail.mockResolvedValueOnce(version);
    await mount();
    await screen.findByRole("heading", { name: version.status === "DRAFT" ? "Standar Sampling: Draft" : "Standar Sampling: Versi 1" });
}
const operations = [
    { kind: "publish", id: "T21.6", trigger: "Terbitkan", confirm: "Terbitkan", title: "Terbitkan standar sampling?", send: service.publish, busy: "Menerbitkan..." },
    { kind: "delete", id: "T21.9", trigger: "Hapus Draft", confirm: "Hapus", title: "Hapus draft standar sampling?", send: service.remove, busy: "Menghapus..." },
] as const;
type Operation = typeof operations[number];
const [publish, remove] = operations;
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const dialog = (op: Operation) => screen.getByRole("dialog", { name: op.title });
function open(op: Operation) { click(op.trigger); return within(dialog(op)); }
function submit(op: Operation) { fireEvent.click(open(op).getByRole("button", { name: op.confirm })); }
async function lose(op: Operation) {
    op.send.mockRejectedValueOnce(lost);
    await load();
    submit(op);
    await waitFor(() => expect(within(dialog(op)).getByRole("alert").textContent).toContain(uncertain));
}
function expectWrites(op: Operation, count: number, version = draft.version) {
    const key: unknown = op.send.mock.calls[0]?.[1].idempotency_key;
    expect(key).toMatch(uuid);
    const args = [slug, { expected_version: version, idempotency_key: key }, expect.any(Function)];
    expect(op.send.mock.calls).toEqual(Array.from({ length: count }, () => args));
    expect(op === publish ? service.remove : service.publish).not.toHaveBeenCalled();
}
async function closeUncertain() {
    click("Tutup");
    const confirm = screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
function expectNoControls() {
    for (const label of ["Terbitkan", "Hapus Draft", "Ubah", "Simpan"]) expect(screen.queryByRole("button", { name: label })).toBeNull();
}
function expectAlert(text: string) {
    expect(screen.getByRole("alert").textContent).toContain(text);
}

it.each([
    ["Tanggal Berlaku", "05 Des 2026"], ["Level Inspeksi", "III"], ["Nilai AQL", "2,125"], ["Batas Inspeksi Penuh", "3"],
    ["Kode Dokumen", published.document_code], ["Revisi", published.revision], ["Dasar Standar", draft.basis], ["Catatan", draft.notes],
])("T21.3 displays %s from the version", async (label, value) => {
    await load(published);
    expect(screen.getByText(label).parentElement?.textContent).toContain(value);
});
it.each([["Dibuat oleh", draft.created_by, draft.created_at], ["Diterbitkan oleh", published.published_by!, published.published_at!]] as const)(
    "T21.3 displays %s with the account and its audit time", async (label, actor, time) => {
        await load(published);
        const field = screen.getByText(label).parentElement;
        expect(field?.textContent).toContain(actor);
        expect(field?.textContent).toContain(formatWib(time));
    },
);
it.each(["Kode Dokumen", "Revisi"])("T21.3 shows an empty %s on the first draft", async (label) => {
    await load();
    expect(screen.getByText(label).parentElement?.textContent).toBe(label + "—");
});
it("T21.4 shows fifteen rows with all seven levels in order", async () => {
    await load();
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(16);
    expect(within(rows[0]!).getAllByRole("columnheader").map(el => el.textContent)).toEqual(["Dari", "Sampai", ...QCInspectionLevel.slice(0, -1), "III · Default"]);
    for (const row of rows.slice(1)) expect(within(row).getAllByRole("cell")).toHaveLength(9);
});
it("T21.4 displays the response at 3.201–10.000 × III", async () => {
    await load();
    const row = screen.getByRole("row", { name: /^3\.201 10\.000 / });
    expect(within(row).getAllByRole("cell").at(-1)?.textContent).toBe("315 · 21 / 22");
});
it("T21.4 preserves server Re independently of Ac", async () => {
    const version = structuredClone(draft);
    version.ranges[0]!.cells[0]!.re = 9;
    await load(version);
    expect(screen.getByRole("cell", { name: "20 · 1 / 9" })).toBeTruthy();
});
it("T21.4 names the open end of the last range", async () => {
    await load();
    expect(within(screen.getAllByRole("row").at(-1)!).getByRole("cell", { name: "dan seterusnya" })).toBeTruthy();
});
it("T21.4 identifies a matrix without lot ranges", async () => {
    await load({ ...draft, ranges: [] });
    expect(within(screen.getByRole("table")).getByText("Belum ada rentang lot")).toBeTruthy();
});
it("T21.4 marks only the default header of this version", async () => {
    await load({ ...draft, default_level: "II" });
    expect(screen.getByRole("columnheader", { name: "II · Default" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "III" })).toBeTruthy();
});
it("T21.5 shows the draft title, pill and all three manage controls", async () => {
    await load();
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(button("Terbitkan")).toBeTruthy();
    expect(button("Hapus Draft")).toBeTruthy();
    expect(button("Ubah")).toBeTruthy();
    expect(screen.queryByText("Default")).toBeNull();
});
it("T21.5 lets a reader see the draft without controls", async () => {
    store.set(currentUserAtom, { ...manager, permissions: ["qc:incoming:read"] });
    await load();
    expect(screen.getByText("Draft")).toBeTruthy();
    expectNoControls();
});
it.each([true, false])("T21.5 published page follows is_default=%s and hides draft controls", async (is_default) => {
    await load({ ...published, is_default });
    expect(screen.getByText("Terbit")).toBeTruthy();
    expect(Boolean(screen.queryByText("Default"))).toBe(is_default);
    expectNoControls();
});

for (const op of operations) {
    it(op.id + " opens " + op.title, async () => {
        await load();
        const view = open(op);
        expect(view.getByRole("heading", { name: op.title })).toBeTruthy();
        if (op === publish) expect(view.getByText("Versi ini berlaku mulai 05 Des 2026. Versi yang terbit tidak dapat diubah atau dihapus.")).toBeTruthy();
    });
    it(op.id + " cancels " + op.kind + " without a write", async () => {
        await load();
        fireEvent.click(open(op).getByRole("button", { name: "Batal" }));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(op.send).not.toHaveBeenCalled();
    });
    it(op.id + " sends one " + op.kind + " with the confirmed version and key", async () => {
        await load();
        op.send.mockImplementationOnce(() => new Promise(() => {}));
        submit(op);
        expect((await screen.findByRole("button", { name: op.busy })).getAttribute("disabled")).not.toBeNull();
        expectWrites(op, 1);
    });
    it("T21.10 " + op.kind + " resends the exact request from the dialog", async () => {
        await lose(op);
        expect(within(dialog(op)).getByRole("alert").textContent).toContain(
            "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.",
        );
        click("Kirim Ulang");
        await waitFor(() => expectWrites(op, 2));
    });
    it("T21.10 " + op.kind + " resends the exact request once after confirmed close", async () => {
        await lose(op);
        await closeUncertain();
        expectAlert(uncertain);
        expect(button("Periksa Data")).toBeTruthy();
        click("Kirim Ulang");
        await waitFor(() => expectWrites(op, 2));
    });
    it.each([[404, "NOT_FOUND"], [422, "VALIDATION_ERROR"]] as const)(
        "T21.10 " + op.kind + " retains the uncertain request after %i %s", async (status, code) => {
            await lose(op);
            const original = attempt();
            op.send.mockRejectedValueOnce(refusal(status, code));
            click("Kirim Ulang");
            await waitFor(() => expect(attempt()?.result?.error).toBeInstanceOf(ApiClientError));
            expect(attempt()).toMatchObject({ key: original.key, payload: original.payload, phase: "uncertain" });
            expectAlert(uncertain);
        },
    );
    it("T21.13 " + op.kind + " keeps the attempt on 403 and checks access with one read", async () => {
        await lose(op);
        await closeUncertain();
        const original = attempt();
        op.send.mockRejectedValueOnce(refusal(403, "FORBIDDEN"));
        click("Kirim Ulang");
        const check = await screen.findByRole("button", { name: "Periksa Akses" });
        expectAlert(uncertain);
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(attempt()).toMatchObject({ key: original.key, payload: original.payload });
        fireEvent.click(check);
        await waitFor(() => expect(service.detail.mock.calls).toEqual([[slug], [slug]]));
        expectWrites(op, 2);
    });
}
it("T21.7 confirms publish with a toast", async () => {
    await load();
    submit(publish);
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(publishToast));
});
it("T21.7 refreshes to the active published version without actions", async () => {
    await load();
    service.detail.mockResolvedValue(published);
    submit(publish);
    expect(await screen.findByText("Default")).toBeTruthy();
    expect(screen.getByText("Terbit")).toBeTruthy();
    expectNoControls();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
const refusals = [
    ["SAMPLING_STANDARD_INCOMPLETE", "Kode dokumen wajib diisi."],
    ["SAMPLING_STANDARD_EFFECTIVE_DATE_PAST", past],
] as const;
it.each(refusals)("T21.8 shows %s with the cause above Info Umum", async (code, message) => {
    await load();
    service.publish.mockRejectedValueOnce(refusal(422, code));
    submit(publish);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(message);
    expect(alert.compareDocumentPosition(screen.getByRole("heading", { name: "Info Umum" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
it.each([["T21.8", publish], ["T21.9", remove]] as const)("%s preserves the draft on a stale request and offers reload", async (_id, op) => {
    await load();
    op.send.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    submit(op);
    expect((await screen.findByRole("alert")).textContent).toContain(stale);
    expect(button("Muat Ulang")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Standar Sampling: Draft" })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
});
it("T21.8 reloads an already published version", async () => {
    await load();
    service.publish.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_PUBLISHED"));
    service.detail.mockResolvedValue(published);
    submit(publish);
    expect(await screen.findByText("Terbit")).toBeTruthy();
    expectAlert(otherSession);
    expectNoControls();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it("T21.9 sends expected_version five after reloading a stale delete", async () => {
    await load();
    service.remove.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
    submit(remove);
    service.detail.mockResolvedValue({ ...draft, version: 5, notes: "Versi terbaru" });
    fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang" }));
    await screen.findByText("Versi terbaru");
    submit(remove);
    await waitFor(() => expect(service.remove.mock.calls).toHaveLength(2));
    expect(service.remove.mock.calls[1]).toEqual([slug, { expected_version: 5, idempotency_key: expect.stringMatching(uuid) }, expect.any(Function)]);
});
it("T21.9 confirms deletion with a toast and opens the list", async () => {
    await load();
    submit(remove);
    await waitFor(() => expect(navigate.mock.calls).toEqual([[listRoute]]));
    expect(store.get(notificationAtom).title).toBe("Draft dihapus");
});
it.each(refusals)("T21.10 releases a refused publish resend after %s", async (code, message) => {
    await lose(publish);
    service.publish.mockRejectedValueOnce(refusal(422, code));
    click("Kirim Ulang");
    await waitFor(() => expectAlert(message));
    expect(attempt()).toBeNull();
    expect(screen.queryByText(uncertain)).toBeNull();
});
it.each(operations)("T21.10 $kind survives a changed read and completes the original replay", async (op) => {
    await lose(op);
    await closeUncertain();
    const original = attempt();
    if (op === publish) service.detail.mockResolvedValue(published);
    else service.detail.mockRejectedValue(refusal(404, "SAMPLING_STANDARD_NOT_FOUND"));
    click("Periksa Data");
    await screen.findByText(op === publish ? "Terbit" : "Standar sampling tidak ditemukan");
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
    expectAlert(uncertain);
    expect(attempt()).toMatchObject({ key: original.key, payload: original.payload });
    op.send.mockResolvedValueOnce({ ...(op === publish ? published : draft), replayed: true });
    click("Kirim Ulang");
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(op === publish ? publishToast : "Draft dihapus"));
    expectWrites(op, 2);
    if (op === remove) expect(navigate.mock.calls).toEqual([[listRoute]]);
});
it("T21.11 shows a published create result with its notice and no actions", async () => {
    markCreated();
    await load(published);
    expectAlert(otherSession);
    expectNoControls();
});
it("T21.11 reads the current version before showing a cached create result", async () => {
    markCreated();
    const key = samplingStandardKeys.detail(slug);
    client.setQueryDefaults(key, { staleTime: 900_000 });
    client.setQueryData(key, draft);
    const fresh = Promise.withResolvers<ResponseQCSamplingStandardDTO>();
    service.detail.mockReturnValueOnce(fresh.promise);
    await mount();
    expect(service.detail.mock.calls).toEqual([[slug]]);
    expect(screen.getByLabelText("Memuat data")).toBeTruthy();
    expectNoControls();
    await act(async () => fresh.resolve(published));
    await screen.findByText("Terbit");
    expectAlert(otherSession);
});
it("T21.11 shows not found when the created draft was deleted", async () => {
    markCreated();
    service.detail.mockRejectedValue(refusal(404, "SAMPLING_STANDARD_NOT_FOUND"));
    await mount();
    await screen.findByText("Standar sampling tidak ditemukan");
    expect(screen.queryByText(saved)).toBeNull();
    expect(service.detail.mock.calls).toEqual([[slug]]);
});
it("T21.11 offers a read-only reload after the create result fails to load", async () => {
    markCreated();
    service.detail.mockRejectedValueOnce(new Error("unavailable"));
    await mount();
    await screen.findByText(saved);
    click("Muat Ulang");
    await screen.findByRole("heading", { name: "Standar Sampling: Draft" });
    expect(screen.queryByText(saved)).toBeNull();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it("F1 removes only the create marker from the current history entry", async () => {
    const href = versionPath + "?view=matrix#ranges";
    markCreated(href);
    const length = history.length;
    await mount();
    await screen.findByRole("button", { name: "Simpan" });
    expect(history.location.state).not.toHaveProperty("samplingStandardCreatedSlug");
    expect(history.location.state).toHaveProperty("source", "list");
    expect(history.location.href).toBe(href);
    expect(history.length).toBe(length);
});
it("F1 shows the version published here in display mode when the same entry mounts again", async () => {
    markCreated();
    const first = await mount();
    fireEvent.click(await screen.findByRole("button", { name: "Batal" }));
    service.detail.mockResolvedValue(published);
    submit(publish);
    await screen.findByText("Default");
    expect(store.get(notificationAtom).title).toBe(publishToast);
    first.unmount();
    await mount();
    await screen.findByRole("heading", { name: "Standar Sampling: Versi 1" });
    expect(screen.queryByText(otherSession)).toBeNull();
    expectNoControls();
});
it("F1 shows the draft in display mode when the same entry mounts again", async () => {
    markCreated();
    const first = await mount();
    await screen.findByRole("button", { name: "Simpan" });
    first.unmount();
    await mount();
    await screen.findByRole("heading", { name: "Standar Sampling: Draft" });
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(button("Ubah")).toBeTruthy();
});
it("F1 shows the load error when a read fails on the next mount of the same entry", async () => {
    markCreated();
    const first = await mount();
    await screen.findByRole("button", { name: "Simpan" });
    first.unmount();
    service.detail.mockRejectedValue(new Error("unavailable"));
    await mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Standar sampling tidak dapat dimuat");
    expect(screen.queryByText(saved)).toBeNull();
});
it("T21.12 closes the confirmed publish with success and a saved refresh notice", async () => {
    await load();
    service.detail.mockRejectedValueOnce(new Error("unavailable"));
    submit(publish);
    await screen.findByText(saved);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.get(notificationAtom).title).toBe(publishToast);
    expect(store.get(errorAtom).message).toBe("");
});
it("T21.12 retries only the read after a confirmed publish", async () => {
    await load();
    service.detail.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(published);
    submit(publish);
    fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang" }));
    await screen.findByText("Default");
    expect(screen.queryByText(saved)).toBeNull();
    expectWrites(publish, 1);
    expect(service.detail.mock.calls).toEqual([[slug], [slug], [slug]]);
});
it("T21.12 keeps the saved notice when the publish refresh cannot find the version", async () => {
    await load();
    service.detail.mockRejectedValueOnce(refusal(404, "SAMPLING_STANDARD_NOT_FOUND"));
    submit(publish);
    await screen.findByText("Standar sampling tidak ditemukan");
    expectAlert(saved);
    expect(button("Muat Ulang")).toBeTruthy();
    expectNoControls();
});
it("T21.13 drops the publish key and payload after the resend ends the act-as session", async () => {
    store.set(actAsTokenAtom, "test-act-as");
    await lose(publish);
    await closeUncertain();
    service.publish.mockImplementationOnce(async () => {
        store.set(actAsTokenAtom, null);
        throw refusal(401, "UNAUTHORIZED");
    });
    click("Kirim Ulang");
    await waitFor(() => expect(attempt()).toBeNull());
    expectAlert(uncertain);
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expectWrites(publish, 2);
});
it.each(operations)("T21.13 $kind drops the attempt after batched returning grants", async op => {
    await lose(op);
    act(() => {
        store.set(currentUserAtom, { ...manager, permissions: ["qc:incoming:read"] });
        store.set(currentUserAtom, manager);
    });
    expect(attempt()).toBeNull();
    expectAlert(uncertain);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expectWrites(op, 1);
});
it("T21.6 confirms the snapshot shown before a background read", async () => {
    await load();
    const view = open(publish);
    act(() => client.setQueryData(samplingStandardKeys.detail(slug), { ...draft, version: 5, effective_from: "2026-12-08" }));
    fireEvent.click(view.getByRole("button", { name: "Terbitkan" }));
    await waitFor(() => expectWrites(publish, 1));
});
it("T49.1 the back link returns to the list search that opened the version (QA Q11)", async () => {
    history.push(versionPath, { samplingStandardListSearch: { status: "DRAFT", page: 3, take: 50 } });
    await load();

    const back = screen.getByRole("link", { name: "Standar Sampling" });
    expect(back.getAttribute("href")).toBe("/qc/sampling-standard?status=DRAFT&page=3&take=50");
});
it("T49.1 a confirmed delete opens the list search that opened the version (QA Q11)", async () => {
    const search = { status: "DRAFT" as const, page: 3, take: 50 };
    history.push(versionPath, { samplingStandardListSearch: search });
    await load();

    submit(remove);

    await waitFor(() => expect(navigate.mock.calls).toEqual([[{ to: "/qc/sampling-standard", search }]]));
});
it("T49.1 without a list search the back link opens the first list page", async () => {
    await load();

    expect(screen.getByRole("link", { name: "Standar Sampling" }).getAttribute("href")).toBe(`/qc/sampling-standard?page=1&take=${listRoute.search.take}`);
});
