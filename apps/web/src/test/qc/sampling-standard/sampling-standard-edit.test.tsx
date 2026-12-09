/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import type { RequestQCSamplingStandardSaveDTO, ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { todayInJakarta } from "@/features/qc/qc-form";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";
import * as hooks from "@/features/qc/sampling-standard/use.sampling-standard";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

const service = vi.hoisted(() => ({ detail: vi.fn(), save: vi.fn(), publish: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);
const router = vi.hoisted(() => ({
    state: { location: { state: { samplingStandardCreatedSlug: "" } } }, navigate: vi.fn(),
    shouldBlock: (): boolean => false, blocked: false, proceed: vi.fn(), reset: vi.fn(),
}));
vi.mock("@tanstack/react-router", async original => ({
    ...await original<typeof import("@tanstack/react-router")>(),
    Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
    useRouter: () => router,
    useLocation: ({ select }: { select: (location: typeof router.state.location) => unknown }) => select(router.state.location),
    useBlocker: (options: { shouldBlockFn: () => boolean }) => {
        router.shouldBlock = options.shouldBlockFn;
        return { status: router.blocked ? "blocked" : "idle", proceed: router.proceed, reset: router.reset };
    },
}));

const slug = "standard-1";
// The command list measures its popover and scrolls the selected option into view.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
HTMLElement.prototype.scrollIntoView = vi.fn();
function isoCell(level: (typeof QCInspectionLevel)[number], { sample_size, ac }: { sample_size: number; ac: number }) {
    return { level, sample_size, ac, re: ac + 1, iso_sample_size: sample_size, iso_ac: ac, is_corrected: false };
}
function makeDraft(bounds: (number | null)[] = [8, 15, null]): ResponseQCSamplingStandardDTO {
    return {
        slug, name: "Draft", status: "DRAFT", version: 3, version_number: null, is_default: false, iso_based: true,
        effective_from: "2026-12-04", default_level: "II", aql: 2.5, full_inspection_limit: 0,
        document_code: "", revision: "", basis: "ISO 2859", notes: "",
        created_by: "qc@example.test", created_at: new Date(), published_at: null, published_by: null,
        ranges: bounds.map((lot_max, i) => ({
            lot_min: i === 0 ? 2 : Number(bounds[i - 1]) + 1, lot_max,
            cells: QCInspectionLevel.map(level => isoCell(level, lot_max === 10000 && level === "III"
                ? { sample_size: 315, ac: 21 } : { sample_size: 20, ac: 1 })),
        })),
    };
}
const published = (version: ResponseQCSamplingStandardDTO): ResponseQCSamplingStandardDTO => ({
    ...version, version: version.version + 1, version_number: 1, status: "PUBLISHED", is_default: true,
});
const manager = {
    id: "qc", role: "STAFF" as const, status: "ACTIVE" as const, email: "qc@example.test",
    permissions: ["qc:incoming:read", "qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"], profile: { first_name: "QC", last_name: null, photo: null },
};
const saved = "Standar sampling tersimpan. Data terbaru gagal dimuat.";
const stale = "Draft sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.";
const uncertain = "Status penyimpanan belum pasti";
const external = "Draft ini sudah diterbitkan di sesi lain.";
const lost = new ApiOutcomeUnknownError("network", new TypeError("Connection lost"));
const refusal = (status: number, code: string) => new ApiClientError(status, "Permintaan ditolak.", { code });
const freshKey = expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
let version: ResponseQCSamplingStandardDTO;
let store: ReturnType<typeof createStore>;
let client: QueryClient;
const observeSlot = () => vi.spyOn(hooks, "useSamplingStandardAttemptSlot");
let slots: ReturnType<typeof observeSlot>;
const attempt = () => slots.mock.results.at(-1)?.value.get();

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T03:00:00Z"));
    vi.resetAllMocks();
    router.state.location.state.samplingStandardCreatedSlug = "";
    router.blocked = false;
    version = makeDraft();
    store = createStore();
    store.set(currentUserAtom, manager);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    slots = observeSlot();
    service.detail.mockImplementation(async () => version);
    service.save.mockImplementation(async (_slug: string, body: RequestQCSamplingStandardSaveDTO) => {
        version = { ...version, ...body, version: version.version + 1,
            ranges: body.ranges.map(row => ({ ...row, cells: row.cells.map(cell => isoCell(cell.level, cell)) })) };
        return version;
    });
});
afterEach(() => { cleanup(); client.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const field = (label: string) => screen.getByLabelText(label, { exact: false });
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const inputValue = (el: HTMLElement) => (el as HTMLInputElement).value;
const page = () => <Provider store={store}><QueryClientProvider client={client}><SamplingStandardPage slug={slug} /></QueryClientProvider></Provider>;
async function load() {
    const view = render(page());
    await screen.findByRole("heading", { name: "Standar Sampling: Draft" });
    return view;
}
async function edit() {
    const view = await load();
    click("Ubah");
    return view;
}
const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const cells = (i: number) => within(rows()[i]!).getAllByRole("cell");
const levelCell = (row = 0, level = "III") => cells(row)[2 + QCInspectionLevel.findIndex(item => item === level)]!;
const cellField = (label: string, row = 0, level = "III") => within(levelCell(row, level)).getByRole("spinbutton", { name: label });
function menu(index: number) { fireEvent.keyDown(within(rows()[index]!).getByRole("button", { name: "Aksi baris" }), { key: "ArrowDown" }); }
async function rowAction(index: number, action: string) {
    menu(index);
    fireEvent.click(await screen.findByRole("menuitem", { name: action }));
}
function boundsOnScreen() {
    return rows().map(row => within(row).getAllByRole("cell").slice(0, 2).map(cell => {
        const input = within(cell).queryByRole("spinbutton");
        return input ? inputValue(input) : cell.textContent;
    }));
}
function expectedBody(draft: ResponseQCSamplingStandardDTO) {
    const { name, default_level, aql, full_inspection_limit, document_code, revision, basis, notes } = draft;
    return { name, default_level, aql, full_inspection_limit, document_code, revision, basis, notes,
        expected_version: draft.version, idempotency_key: freshKey,
        ranges: draft.ranges.map(row => ({ ...row, cells: row.cells.map(({ level, ac, sample_size }) => ({ level, ac, sample_size })) })) };
}
async function lose() {
    await edit();
    change(field("Kode Dokumen"), "IK.draft");
    service.save.mockRejectedValueOnce(lost);
    click("Simpan");
    await screen.findByText(uncertain);
}
function expectResend() {
    const args = service.save.mock.calls[0]!;
    expect(args).toEqual([slug, expect.objectContaining({ document_code: "IK.draft", idempotency_key: freshKey }), expect.any(Function)]);
    expect(service.save.mock.calls[1]).toEqual([slug, args[1], expect.any(Function)]);
}
it("T22.4 Ubah opens edit mode without navigation", async () => {
    await edit();
    expect(button("Simpan")).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
});
it("T22.4 opens a newly created draft in edit mode", async () => {
    router.state.location.state.samplingStandardCreatedSlug = slug;
    await load();
    expect(button("Simpan")).toBeTruthy();
});
it.each(["Ubah", "Terbitkan", "Hapus Draft"])("T22.4 hides %s in edit mode", async name => {
    await edit();
    expect(screen.queryByRole("button", { name })).toBeNull();
});
it("T22.4 keeps a created draft read-only for a reader", async () => {
    router.state.location.state.samplingStandardCreatedSlug = slug;
    store.set(currentUserAtom, { ...manager, permissions: ["qc:incoming:read"] });
    await load();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ubah" })).toBeNull();
});
it.each(["Tanggal Berlaku", "Level Inspeksi", "Nilai AQL", "Batas Inspeksi Penuh", "Kode Dokumen", "Revisi", "Dasar Standar", "Catatan"])(
    "T22.5 exposes the %s field", async label => { await edit(); expect(field(label)).toBeTruthy(); },
);
it("T22.5 lists the seven inspection levels", async () => {
    await edit();
    fireEvent.click(field("Level Inspeksi"));
    expect((await screen.findAllByRole("option")).map(el => el.textContent)).toEqual(QCInspectionLevel);
});
it("T22.5 sets the earliest selectable date to today in Jakarta", async () => {
    await edit();
    fireEvent.click(field("Tanggal Berlaku"));
    expect(document.querySelector<HTMLButtonElement>('button[data-day="2026-12-04"]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('button[data-day="2026-12-05"]')?.disabled).toBe(false);
});
it("T22.5 connects Catatan to its permanent visibility hint", async () => {
    await edit();
    expect(document.getElementById(field("Catatan").getAttribute("aria-describedby")!)?.textContent)
        .toBe("Catatan terlihat oleh semua pembaca dan tersimpan permanen. Jangan isi data pribadi.");
});
it("T22.6 only the first row edits Dari", async () => {
    await edit();
    expect(screen.getAllByRole("spinbutton", { name: "Dari" })).toHaveLength(1);
    expect(boundsOnScreen()).toEqual([["2","8"],["9","15"],["16","dan seterusnya"]]);
});
it("T22.6 gives every level an n and Ac input", async () => {
    await edit();
    for (const row of rows()) {
        expect(within(row).getAllByRole("spinbutton", { name: "n" })).toHaveLength(7);
        expect(within(row).getAllByRole("spinbutton", { name: "Ac" })).toHaveLength(7);
    }
});
it("T22.6 previews Re from the typed Ac", async () => {
    await edit();
    change(cellField("Ac"), "5");
    expect(within(levelCell()).getByText("Re 6")).toBeTruthy();
});
it.each([
    ["first", 0, [["2","15"],["16","dan seterusnya"]]], ["middle", 1, [["2","8"],["9","dan seterusnya"]]],
    ["last", 2, [["2","8"],["9","dan seterusnya"]]],
] as const)("T22.7 removes the %s row through its menu", async (_, i, bounds) => {
    await edit(); await rowAction(i, "Keluarkan Rentang");
    expect(boundsOnScreen()).toEqual(bounds);
});
it("T22.7 hides removal on the only row", async () => {
    version = makeDraft([null]);
    await edit(); menu(0);
    expect(await screen.findByRole("menuitem", { name: "Pecah Rentang" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Keluarkan Rentang" })).toBeNull();
});
it("T22.7 Batal restores the removed row", async () => {
    await edit(); await rowAction(1, "Keluarkan Rentang"); click("Batal"); click("Buang"); click("Ubah");
    expect(boundsOnScreen()).toEqual([["2","8"],["9","15"],["16","dan seterusnya"]]);
    expect(service.save).not.toHaveBeenCalled();
});
it("T22.7 clears Sampai on the split row", async () => {
    await edit(); await rowAction(1, "Pecah Rentang");
    expect(inputValue(within(rows()[1]!).getByRole("spinbutton", { name: "Sampai" }))).toBe("");
});
it("T22.7 gives the new row the old Sampai", async () => {
    await edit(); await rowAction(1, "Pecah Rentang");
    expect(inputValue(within(rows()[2]!).getByRole("spinbutton", { name: "Sampai" }))).toBe("15");
});
it("T22.7 copies the edited cells into the new row", async () => {
    await edit(); change(cellField("Ac", 1), "4"); await rowAction(1, "Pecah Rentang");
    for (const level of QCInspectionLevel) for (const label of ["Ac", "n"]) {
        expect(inputValue(cellField(label, 2, level))).toBe(inputValue(cellField(label, 1, level)));
    }
    expect(inputValue(cellField("Ac", 2))).toBe("4");
});
async function saveAc5() {
    version = makeDraft([280, 500, null]);
    const expected = expectedBody(version);
    await edit();
    change(cellField("n", 1), "50"); change(cellField("Ac", 1), "5");
    Object.assign(expected.ranges[1]!.cells.at(-1)!, { sample_size: 50, ac: 5 });
    click("Simpan"); await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    return expected;
}
it("T22.8 sends the whole PUT with the loaded version and UUID", async () => {
    const expected = await saveAc5();
    expect(service.save.mock.calls).toEqual([[slug, expected, expect.any(Function)]]);
});
it("T22.8 sends an open last range when editing a draft with a previously closed last range", async () => {
    version = makeDraft([8, 15, 100]);
    await edit();
    expect(within(rows()[2]!).getByText("dan seterusnya")).toBeTruthy();
    click("Simpan");
    await waitFor(() => expect(service.save).toHaveBeenCalledOnce());
    expect(service.save.mock.calls[0]![1].ranges[2].lot_max).toBeNull();
});
it("T22.8 shows the returned 281–500 × III in display mode", async () => {
    await saveAc5(); await screen.findByText("50 · 5 / 6");
    expect(within(rows()[1]!).getAllByRole("cell").at(-1)?.textContent).toBe("50 · 5 / 6");
    expect(button("Ubah")).toBeTruthy();
});
it("T22.8 shows the save success toast", async () => {
    await saveAc5();
    await waitFor(() => expect(store.get(notificationAtom).title).toBe("Perubahan disimpan"));
});
it.each([["n", "0", "n minimal 1"], ["Ac", "-1", "Ac minimal 0"], ["Ac", "3", "Ac harus lebih kecil dari n"]])(
    "T22.9 marks %s=%s in its cell without sending", async (label, value, message) => {
        await edit(); change(cellField("n"), "3"); change(cellField(label), value); click("Simpan");
        expect(await within(levelCell()).findByText(message)).toBeTruthy(); expect(service.save).not.toHaveBeenCalled();
    },
);
it("T22.9 marks full inspection limit 1000001 without sending", async () => {
    await edit(); change(field("Batas Inspeksi Penuh"), "1000001"); click("Simpan");
    expect(await screen.findByText("Batas Inspeksi Penuh maksimal 1.000.000")).toBeTruthy();
    expect(service.save).not.toHaveBeenCalled();
});
it.each([["document_code"], [["ranges", 0, "cells", 6, "ac"]]] as const)("T22.10 maps a server issue at %s", async path => {
    await edit(); service.save.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { details: [{ path, message: "Nilai ditolak" }] }));
    click("Simpan");
    const target = Array.isArray(path) ? levelCell() : field("Kode Dokumen").parentElement!.parentElement!;
    expect(await within(target).findByText("Nilai ditolak")).toBeTruthy();
});
it("T22.10 retains typed values until the stale reload", async () => {
    await edit(); change(field("Revisi"), "Rev draf");
    service.save.mockRejectedValueOnce(refusal(409, "STALE_VERSION")); click("Simpan");
    await screen.findByText(stale); expect(inputValue(field("Revisi"))).toBe("Rev draf");
    version = { ...version, revision: "Rev baru", version: 5 }; click("Muat Ulang");
    await screen.findByText("Rev baru"); expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it("T22.10 reloads a published draft and discards the refused edit", async () => {
    await edit(); change(field("Revisi"), "Rev draf"); version = published(version);
    service.save.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_PUBLISHED")); click("Simpan");
    await screen.findByText("Terbit"); expect(screen.getByText(external)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]); expect(store.get(notificationAtom).title).not.toBe("Perubahan disimpan");
});
it("T22.10 shows a page alert for 413", async () => {
    await edit(); service.save.mockRejectedValueOnce(refusal(413, "PAYLOAD_TOO_LARGE")); click("Simpan");
    expect((await screen.findByRole("alert")).textContent).toContain("Permintaan ditolak.");
});
it("T22.11 locks the header and matrix inputs after a lost answer", async () => {
    await lose();
    expect((field("Kode Dokumen") as HTMLInputElement).readOnly).toBe(true);
    expect((cellField("Ac") as HTMLInputElement).readOnly).toBe(true);
});
it("T22.11 places the warning above Info Umum", async () => {
    await lose();
    expect(screen.getByRole("alert").compareDocumentPosition(screen.getByRole("heading", { name: "Info Umum" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
it("T22.11 offers resend in the footer", async () => {
    await lose();
    expect(button("Kirim Ulang").closest("footer")).toBeTruthy();
});
async function checkPublished() {
    await lose();
    const held = attempt();
    version = published(version);
    click("Periksa Data");
    await screen.findByText("Terbit");
    return held;
}
it("T22.11 checks the changed version with exactly one read", async () => {
    await checkPublished();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
    expect(service.save).toHaveBeenCalledOnce();
});
it("T22.11 keeps typed values and the original attempt after the published read", async () => {
    const held = await checkPublished();
    expect(inputValue(field("Kode Dokumen"))).toBe("IK.draft");
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload });
});
it("T22.11 replays the exact PUT successfully after the published read", async () => {
    await checkPublished();
    service.save.mockResolvedValueOnce({ ...version, replayed: true }); click("Kirim Ulang");
    await waitFor(() => expect(store.get(notificationAtom).title).toBe("Perubahan disimpan"));
    expectResend(); expect(attempt()).toBeNull(); expect(screen.queryByText(uncertain)).toBeNull();
});
it("T22.11 confirms a published refusal on resend", async () => {
    await lose(); version = published(version); service.save.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_PUBLISHED"));
    click("Kirim Ulang"); await screen.findByText("Terbit"); expect(screen.getByText(external)).toBeTruthy();
    expectResend(); expect(attempt()).toBeNull(); expect(screen.queryByText(uncertain)).toBeNull();
});
it("T22.11 keeps recovery available after a version read returns 404", async () => {
    await lose();
    const held = attempt();
    service.detail.mockRejectedValueOnce(refusal(404, "SAMPLING_STANDARD_NOT_FOUND"));
    click("Periksa Data");
    await screen.findByText("Standar sampling tidak ditemukan");
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload });
    expect(button("Kirim Ulang")).toBeTruthy();
});
it("T22.11 removes the key and the typed draft when the manager session changes", async () => {
    await lose();
    act(() => store.set(currentUserAtom, { ...manager, id: "reader", permissions: ["qc:incoming:read"] }));
    await waitFor(() => expect(attempt()).toBeNull());
    expect(screen.getByText(uncertain)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(screen.queryByDisplayValue("IK.draft")).toBeNull();
});
it("T22.11 save drops the attempt and typed draft after batched returning grants", async () => {
    await lose();
    act(() => {
        store.set(currentUserAtom, { ...manager, permissions: ["qc:incoming:read"] });
        store.set(currentUserAtom, manager);
    });
    expect(attempt()).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(uncertain);
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(screen.queryByDisplayValue("IK.draft")).toBeNull();
    expect(service.save.mock.calls).toEqual([[slug, { ...expectedBody(version), document_code: "IK.draft" }, expect.any(Function)]]);
});
it("T22.12 confirms a listed stale refusal on resend", async () => {
    await lose(); service.save.mockRejectedValueOnce(refusal(409, "STALE_VERSION")); click("Kirim Ulang");
    await screen.findByText(stale); expectResend(); expect(attempt()).toBeNull();
});
it.each([[404, "NOT_FOUND"], [422, "VALIDATION_ERROR"]] as const)("T22.12 preserves the uncertain save after %i %s", async (status, code) => {
    await lose(); const held = attempt(); service.save.mockRejectedValueOnce(refusal(status, code)); click("Kirim Ulang");
    await waitFor(() => expect(attempt()?.result?.error).toBeInstanceOf(ApiClientError));
    expect(screen.getByText(uncertain)).toBeTruthy(); expectResend();
    expect(attempt()).toMatchObject({ key: held.key, payload: held.payload, phase: "uncertain" });
});
it("T22.13 asks before discarding a changed draft", async () => {
    await edit(); change(field("Revisi"), "Rev draf"); click("Batal");
    const dialog = screen.getByRole("dialog", { name: "Buang perubahan?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" })); expect(inputValue(field("Revisi"))).toBe("Rev draf");
});
it("T22.13 asks before leaving a changed draft in the router", async () => {
    const view = await edit(); change(field("Revisi"), "Rev draf");
    expect(router.shouldBlock()).toBe(true); router.blocked = true; view.rerender(page());
    const dialog = screen.getByRole("dialog", { name: "Tinggalkan halaman tanpa menyimpan?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tinggalkan" })); expect(router.proceed).toHaveBeenCalledOnce();
});
it("T22.13 leaves an unchanged draft without either confirmation", async () => {
    await edit(); expect(router.shouldBlock()).toBe(false); click("Batal");
    expect(screen.queryByRole("dialog")).toBeNull(); expect(button("Ubah")).toBeTruthy();
});
it("T22.14 confirms save before the refresh settles, then shows the saved alert without an error toast", async () => {
    await edit(); const refresh = Promise.withResolvers<ResponseQCSamplingStandardDTO>(); service.detail.mockReturnValueOnce(refresh.promise);
    click("Simpan"); await waitFor(() => expect(store.get(notificationAtom).title).toBe("Perubahan disimpan"));
    expect(screen.queryByLabelText("Kode Dokumen")).toBeNull();
    await act(async () => refresh.reject(new Error("offline"))); await screen.findByText(saved);
    expect(screen.getByRole("heading", { name: "Info Umum" })).toBeTruthy(); expect(store.get(errorAtom).message).toBe("");
});
it("T22.14 Muat Ulang reads again without a second PUT", async () => {
    await edit(); service.detail.mockRejectedValueOnce(new Error("offline")); click("Simpan"); await screen.findByText(saved);
    click("Muat Ulang"); await waitFor(() => expect(screen.queryByText(saved)).toBeNull());
    expect(service.detail.mock.calls).toEqual([[slug], [slug], [slug]]); expect(service.save).toHaveBeenCalledOnce();
});
function publishDraft() {
    click("Terbitkan");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Terbitkan" }));
}
it("T22.15 publishes the first draft on the same day after correcting the refused version", async () => {
    version = makeDraft([8,15,25,50,90,150,280,500,1200,3200,10000,35000,150000,500000,null]);
    service.publish.mockImplementation(async () => {
        if (!version.document_code || !version.revision) throw new ApiClientError(422, "Kode dokumen wajib diisi.", { code: "SAMPLING_STANDARD_INCOMPLETE" });
        version = published(version); return version;
    });
    await load(); expect(screen.getByText("Kode Dokumen").parentElement?.textContent).toContain("—");
    expect(screen.getByText("Revisi").parentElement?.textContent).toContain("—"); publishDraft();
    await screen.findByText("Standar tidak dapat diterbitkan. Kode dokumen wajib diisi."); click("Ubah");
    const updated = { document_code: "IK.QC.01.01", revision: "Rev 00", default_level: "III", full_inspection_limit: 3, effective_from: todayInJakarta() };
    const expected = { ...expectedBody(version), ...updated };
    change(field("Kode Dokumen"), updated.document_code); change(field("Revisi"), updated.revision);
    fireEvent.click(field("Level Inspeksi")); fireEvent.click(await screen.findByRole("option", { name: "III" }));
    change(field("Batas Inspeksi Penuh"), "3"); fireEvent.click(field("Tanggal Berlaku"));
    fireEvent.click(document.querySelector<HTMLButtonElement>(`button[data-day="${updated.effective_from}"]`)!); click("Simpan");
    await screen.findByRole("button", { name: "Ubah" }); expect(service.save.mock.calls).toEqual([[slug, expected, expect.any(Function)]]);
    await screen.findByText(updated.document_code); publishDraft(); await screen.findByText("Default"); expect(screen.getByText("Terbit")).toBeTruthy();
    expect(store.get(notificationAtom).title).toBe("Standar sampling versi 1 diterbitkan");
    expect(service.publish.mock.calls).toEqual([3,4].map(expected_version => [slug, { expected_version, idempotency_key: freshKey }, expect.any(Function)]));
// The case fills a whole header and publishes twice: about 14 s alone, past the 30 s default under the full parallel suite.
}, 60_000);
it("T22.16 locks the draft and retains the key after a permission refusal", async () => {
    await lose(); const held = attempt(); service.save.mockRejectedValueOnce(refusal(403, "FORBIDDEN")); click("Kirim Ulang");
    await screen.findByRole("button", { name: "Periksa Akses" }); expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect((field("Revisi") as HTMLInputElement).readOnly).toBe(true); expect(attempt()).toMatchObject({ key: held.key, payload: held.payload });
});
it("T22.16 Periksa Akses sends one read and no write", async () => {
    await lose(); service.save.mockRejectedValueOnce(refusal(403, "FORBIDDEN")); click("Kirim Ulang");
    fireEvent.click(await screen.findByRole("button", { name: "Periksa Akses" }));
    await waitFor(() => expect(service.detail.mock.calls).toEqual([[slug], [slug]])); expectResend(); expect(service.save).toHaveBeenCalledTimes(2);
});
