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
import { correctedVersion, isoVersion, legacyVersion } from "./sampling-standard-iso.fixture";

const service = vi.hoisted(() => ({
    detail: vi.fn(), publish: vi.fn(), remove: vi.fn(), setDefault: vi.fn(), setSpecialDefault: vi.fn(), archive: vi.fn(), restore: vi.fn(),
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);
const page = vi.hoisted(() => ({ reloadPage: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/reload-page", () => page);
const slug = "standard-1";
// The "Dikoreksi" tooltip measures its trigger.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const versionPath = "/qc/sampling-standard/" + slug;
const draft = isoVersion(4, {
    slug, version: 3, full_inspection_limit: 3, basis: "ISO 2859", notes: "Inspeksi awal",
    created_at: new Date("2026-12-02T03:45:00Z"), created_by: "staff@example.test",
});
// AC6, AC8: the first publish of a draft with an empty document code makes it the default.
const published: ResponseQCSamplingStandardDTO = {
    ...draft, version: 4, version_number: 1, status: "PUBLISHED", is_default: true,
    published_at: new Date("2026-12-05T02:30:00Z"), published_by: "kepala@example.test",
};
const other = isoVersion(1, {
    slug, status: "PUBLISHED", version_number: 2, version: 6, document_code: "IK.QC.01.02", revision: "Rev 01",
    published_at: new Date("2026-12-06T02:30:00Z"), published_by: "kepala@example.test",
});
const archived: ResponseQCSamplingStandardDTO = { ...other, status: "ARCHIVED", version: 7 };
const keys = { read: "qc:sampling-standard:read", write: "qc:sampling-standard:write", publish: "qc:sampling-standard:publish" };
const user = (permissions: string[]) => ({
    id: "staff", role: "STAFF" as const, status: "ACTIVE" as const, email: draft.created_by,
    permissions, profile: { first_name: "QC", last_name: null, photo: null },
});
const manager = user(["qc:incoming:read", keys.read, keys.write, keys.publish]);
const reader = user([keys.read]);
const editor = user([keys.read, keys.write]);
const publisher = user([keys.read, keys.publish]);
const refusal = (status: number, code: string) => new ApiClientError(status, "Permintaan ditolak.", {
    code, details: [{ path: "name", message: "Nama versi wajib diisi." }],
});
const lost = new ApiOutcomeUnknownError("network", new TypeError("Connection lost"));
const saved = "Standar sampling tersimpan. Data terbaru gagal dimuat.";
const uncertain = "Status penyimpanan belum pasti";
const stale = "Draft sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.";
const otherSession = "Draft ini sudah diterbitkan di sesi lain.";
const replayUnavailable = "Muat ulang halaman untuk memeriksa hasil";
const maintainer = "Standar sampling diatur oleh pengguna dengan hak Ubah atau Terbitkan Standar Sampling.";
const publishToast = "Umum AQL 4,0 diterbitkan";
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
    await screen.findByRole("heading", { level: 1, name: version.name });
}
const operations = [
    { kind: "publish", id: "T21.6", trigger: "Terbitkan", confirm: "Terbitkan", title: "Terbitkan standar sampling?", send: service.publish, busy: "Menerbitkan..." },
    { kind: "delete", id: "T21.9", trigger: "Hapus Draft", confirm: "Hapus", title: "Hapus draft standar sampling?", send: service.remove, busy: "Menghapus..." },
] as const;
type Operation = typeof operations[number];
const [publish, remove] = operations;
const transitions = [
    { kind: "set-default", ac: "AC9", trigger: "Jadikan Default", send: service.setDefault, from: other,
        to: { ...other, is_default: true, version: 7 }, toast: "Kritis AQL 1,0 sekarang menjadi default", shows: "Default" },
    { kind: "archive", ac: "AC11", trigger: "Arsipkan", send: service.archive, from: other,
        to: { ...other, status: "ARCHIVED", version: 7 }, toast: "Kritis AQL 1,0 diarsipkan", shows: "Arsip" },
    { kind: "restore", ac: "AC11", trigger: "Pulihkan", send: service.restore, from: archived,
        to: { ...archived, status: "PUBLISHED", version: 8 }, toast: "Kritis AQL 1,0 dipulihkan", shows: "Terbit" },
] as const;
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const dialog = (op: Operation) => screen.getByRole("dialog", { name: op.title });
const headerActions = () => within(screen.getByRole("banner")).queryAllByRole("button").map(el => el.textContent);
function open(op: Operation) { click(op.trigger); return within(dialog(op)); }
function submit(op: Operation) { fireEvent.click(open(op).getByRole("button", { name: op.confirm })); }
async function lose(op: Operation) {
    op.send.mockRejectedValueOnce(lost);
    await load();
    submit(op);
    await waitFor(() => expect(within(dialog(op)).getByRole("alert").textContent).toContain(uncertain));
}
function expectWrites(op: Pick<Operation, "send">, count: number, version = draft.version) {
    const key: unknown = op.send.mock.calls[0]?.[1].idempotency_key;
    expect(key).toMatch(uuid);
    const args = [slug, { expected_version: version, idempotency_key: key }, expect.any(Function)];
    expect(op.send.mock.calls).toEqual(Array.from({ length: count }, () => args));
    const others = [service.publish, service.remove, service.setDefault, service.setSpecialDefault, service.archive, service.restore]
        .filter(send => send !== op.send);
    for (const send of others) expect(send).not.toHaveBeenCalled();
}
async function closeUncertain() {
    click("Tutup");
    const confirm = screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
function expectNoControls() {
    for (const label of ["Terbitkan", "Hapus Draft", "Ubah", "Simpan", "Jadikan Default", "Arsipkan", "Pulihkan"]) {
        expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
}
function expectAlert(text: string) {
    expect(screen.getAllByRole("alert").map(el => el.textContent).join(" ")).toContain(text);
}
const matrixRow = (range: string) => within(screen.getByRole("table")).getAllByRole("row")
    .find(row => within(row).queryAllByRole("cell")[0]?.textContent === range)!;
const levelCell = (range: string, level: string) => within(matrixRow(range)).getAllByRole("cell")[1 + QCInspectionLevel.findIndex(item => item === level)]!;

it.each([
    ["Nama Versi", draft.name], ["Nilai AQL", "4,0"], ["Level Inspeksi", "II"], ["Batas Inspeksi Penuh", "3"],
    ["Kode Dokumen", other.document_code], ["Revisi", other.revision], ["Dasar Standar", "ISO 2859-1"], ["Catatan", draft.notes],
])("T21.3 displays %s from the version", async (label, value) => {
    await load(label === "Kode Dokumen" || label === "Revisi" || label === "Dasar Standar" ? other : draft);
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
it("T17 AC30 shows Tanggal berlaku (lama) only on a legacy version", async () => {
    await load(legacyVersion());
    expect(screen.getByText("Tanggal berlaku (lama)").parentElement?.textContent).toContain("13 Jul 2026");
    cleanup();
    await load();
    expect(screen.queryByText("Tanggal berlaku (lama)")).toBeNull();
    expect(screen.queryByText("Tanggal Berlaku")).toBeNull();
});
it("T21.4 shows the fifteen ISO ranges with all seven levels in order", async () => {
    await load();
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(16);
    expect(within(rows[0]!).getAllByRole("columnheader").map(el => el.textContent))
        .toEqual(["Rentang Lot", "S1", "S2", "S3", "S4", "I", "II · Default", "III"]);
    for (const row of rows.slice(1)) expect(within(row).getAllByRole("cell")).toHaveLength(8);
});
it("T17 AC1 shows 3.201–10.000 × III as 315 · 21 / 22 under the ISO legend, with no corrected cell", async () => {
    await load();
    expect(levelCell("3.201–10.000", "III").textContent).toBe("315 · 21 / 22");
    expect(screen.getByText("Matriks dari ISO 2859-1, AQL 4,0, inspeksi normal, sampling tunggal.")).toBeTruthy();
    expect(screen.queryByText("Dikoreksi")).toBeNull();
    expect(screen.queryByText("Matriks lama, tanpa pembanding ISO")).toBeNull();
});
it.each([["draft", "DRAFT"], ["published", "PUBLISHED"]] as const)("T17 AC3 marks the corrected 281–500 × III cell on the %s with its ISO tooltip", async (_name, status) => {
    await load(correctedVersion({ status, version_number: status === "DRAFT" ? null : 1, is_default: status === "PUBLISHED" }));
    const cell = levelCell("281–500", "III");
    expect(cell.textContent).toContain("50 · 5 / 6");
    expect(screen.getAllByText("Dikoreksi")).toHaveLength(1);
    act(() => within(cell).getByText("Dikoreksi").closest<HTMLElement>("[tabindex='0']")!.focus());
    expect((await screen.findByRole("tooltip")).textContent).toBe("Nilai ISO: n 80 · Ac 7");
});
it("T17 AC30 shows a legacy matrix as stored, with its note and without a corrected mark", async () => {
    await load(legacyVersion());
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map(row => within(row).getAllByRole("cell")[0]?.textContent)).toEqual(["2–8", "9–500", "≥ 501"]);
    expect(screen.getByText("Matriks lama, tanpa pembanding ISO")).toBeTruthy();
    expect(screen.queryByText(/Matriks dari ISO 2859-1/)).toBeNull();
    expect(screen.queryByText("Dikoreksi")).toBeNull();
    expect(screen.getByText("Nilai AQL").parentElement?.textContent).toContain("2,125");
});
it("T21.4 preserves server Re independently of Ac", async () => {
    const version = structuredClone(draft);
    version.ranges[0]!.cells[0]!.re = 9;
    await load(version);
    expect(levelCell("2–8", "S1").textContent).toBe("3 · 0 / 9");
});
it("T21.4 names the open end of the last range", async () => {
    await load();
    expect(within(screen.getAllByRole("row").at(-1)!).getAllByRole("cell")[0]?.textContent).toBe("≥ 500.001");
});
it("T21.4 identifies a matrix without lot ranges", async () => {
    await load({ ...draft, ranges: [] });
    expect(within(screen.getByRole("table")).getByText("Belum ada rentang lot")).toBeTruthy();
});
it("T21.4 marks only the default header of this version", async () => {
    await load({ ...draft, default_level: "III" });
    expect(screen.getByRole("columnheader", { name: "III · Default" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "II" })).toBeTruthy();
});
it("T21.5 shows the version name as the title with the Draft pill", async () => {
    await load();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Umum AQL 4,0");
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.queryByText("Default")).toBeNull();
});
it.each([
    ["Kepala QC", manager, draft, ["Terbitkan", "Ubah", "Hapus Draft"]],
    ["editor (AC22)", editor, draft, ["Ubah", "Hapus Draft"]],
    ["publisher", publisher, draft, ["Terbitkan"]],
    ["reader (AC21)", reader, draft, []],
    // special-test BR6 (A6): the default version can take the mark "Default Uji Khusus" too.
    ["Kepala QC on the default (AC10)", manager, published, ["Jadikan Default Uji Khusus"]],
    ["Kepala QC on a published version", manager, other, ["Jadikan Default", "Jadikan Default Uji Khusus", "Arsipkan"]],
    ["publisher on a published version", publisher, other, ["Jadikan Default", "Jadikan Default Uji Khusus", "Arsipkan"]],
    // special-test ui.md: the marked version has no "Jadikan Default Uji Khusus" and no "Arsipkan" (AC13).
    ["Kepala QC on the Default Uji Khusus", manager, { ...other, is_special_default: true, special_default_slug: slug }, ["Jadikan Default"]],
    ["Kepala QC on the default with the mark", manager, { ...published, is_special_default: true, special_default_slug: slug }, []],
    ["editor on a published version", editor, other, []],
    ["reader on a published version (AC21)", reader, other, []],
    ["Kepala QC on an archived version", manager, archived, ["Pulihkan"]],
    ["reader on an archived version (AC21)", reader, archived, []],
] as const)("T17 header actions for the %s", async (_name, who, version, actions) => {
    store.set(currentUserAtom, who);
    await load(version);
    expect(headerActions()).toEqual(actions);
});
it.each([["without", editor, "bg-primary"], ["with", manager, "border"]] as const)("T17 AC22 Ubah is primary only %s the publish key", async (_name, who, style) => {
    store.set(currentUserAtom, who);
    await load();
    expect(button("Ubah").className).toContain(style);
    expect(button("Hapus Draft").className).toContain("bg-destructive");
});
it.each([["reader", reader, true], ["editor", editor, false], ["publisher", publisher, false]] as const)(
    "T17 AC27 the maintainer note shows for the %s=%s", async (_name, who, shown) => {
        store.set(currentUserAtom, who);
        await load();
        expect(Boolean(screen.queryByText(maintainer))).toBe(shown);
    },
);
it.each([true, false])("T21.5 published page follows is_default=%s with the Terbit pill", async (is_default) => {
    await load({ ...published, is_default });
    expect(screen.getByText("Terbit")).toBeTruthy();
    expect(Boolean(screen.queryByText("Default"))).toBe(is_default);
});
it("T21.5 shows the Arsip pill on an archived version", async () => {
    await load(archived);
    expect(screen.getByText("Arsip")).toBeTruthy();
    expect(screen.queryByText("Default")).toBeNull();
});

for (const op of operations) {
    it(op.id + " opens " + op.title, async () => {
        await load();
        const view = open(op);
        expect(view.getByRole("heading", { name: op.title })).toBeTruthy();
        expect(view.getByText(op === publish ? "Versi yang terbit tidak dapat diubah atau dihapus." : "Draft yang dihapus tidak dapat dipulihkan.")).toBeTruthy();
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
it("T21.7 confirms publish with a toast that names the version", async () => {
    await load();
    submit(publish);
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(publishToast));
});
it("T21.7 AC6 AC8 the first publish of a draft without a document code shows Terbit and Default without actions", async () => {
    await load();
    service.detail.mockResolvedValue(published);
    submit(publish);
    expect(await screen.findByText("Default")).toBeTruthy();
    expect(screen.getByText("Terbit")).toBeTruthy();
    expect(screen.getByText("Kode Dokumen").parentElement?.textContent).toBe("Kode Dokumen—");
    expectNoControls();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
// The rule of the former EFFECTIVE_DATE_PAST row (a publish date in the past) is removed: publish takes no date
// (api.md → Error cases). Its row now proves the post-replay code STALE_VERSION of flow.md → Post-replay codes.
const refusals = [
    ["SAMPLING_STANDARD_INCOMPLETE", "Standar tidak dapat diterbitkan. Nama versi wajib diisi."],
    ["STALE_VERSION", stale],
] as const;
it.each(refusals)("T21.8 shows %s with the cause above Info Umum", async (code, message) => {
    await load();
    service.publish.mockRejectedValueOnce(refusal(code === "STALE_VERSION" ? 409 : 422, code));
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
    expect(screen.getByRole("heading", { level: 1, name: draft.name })).toBeTruthy();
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
    service.publish.mockRejectedValueOnce(refusal(code === "STALE_VERSION" ? 409 : 422, code));
    click("Kirim Ulang");
    await waitFor(() => expectAlert(message));
    expect(attempt()).toBeNull();
    expect(screen.queryByText(uncertain)).toBeNull();
});
it("T17 AC32 a resend answered IDEMPOTENCY_REPLAY_UNAVAILABLE keeps the uncertain publish and offers only a page reload", async () => {
    await lose(publish);
    const original = attempt();
    service.publish.mockRejectedValueOnce(refusal(409, "IDEMPOTENCY_REPLAY_UNAVAILABLE"));
    click("Kirim Ulang");
    await waitFor(() => expect(within(dialog(publish)).getByRole("alert").textContent).toContain(replayUnavailable));
    expect(within(dialog(publish)).getByRole("alert").textContent).toContain(uncertain);
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(attempt()).toMatchObject({ key: original.key, payload: original.payload, phase: "uncertain" });
    fireEvent.click(within(dialog(publish)).getByRole("button", { name: "Muat Ulang" }));
    expect(page.reloadPage).toHaveBeenCalledOnce();
    await closeUncertain();
    expectAlert(replayUnavailable);
    expect(button("Muat Ulang")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expectWrites(publish, 2);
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

for (const t of transitions) {
    it(`T17 ${t.ac} ${t.trigger} sends one request with the shown version and no confirmation`, async () => {
        await load(t.from);
        t.send.mockResolvedValueOnce(t.to);
        service.detail.mockResolvedValue(t.to);
        click(t.trigger);
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() => expect(store.get(notificationAtom).title).toBe(t.toast));
        expect(await screen.findByText(t.shows)).toBeTruthy();
        expectWrites(t, 1, t.from.version);
        expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
    });
    it(`T17 ${t.trigger} resends the exact request from the page after a lost answer`, async () => {
        await load(t.from);
        t.send.mockRejectedValueOnce(lost);
        click(t.trigger);
        await waitFor(() => expectAlert(uncertain));
        expect(headerActions()).toEqual([]);
        t.send.mockResolvedValueOnce({ ...t.to, replayed: true });
        service.detail.mockResolvedValue(t.to);
        click("Kirim Ulang");
        await waitFor(() => expect(store.get(notificationAtom).title).toBe(t.toast));
        expectWrites(t, 2, t.from.version);
        expect(screen.queryByText(uncertain)).toBeNull();
    });
    it(`T17 ${t.trigger} keeps the version on a stale refusal and offers reload`, async () => {
        await load(t.from);
        t.send.mockRejectedValueOnce(refusal(409, "STALE_VERSION"));
        click(t.trigger);
        expect((await screen.findByRole("alert")).textContent).toContain("Versi ini sudah diubah di sesi lain. Muat ulang untuk melihat data terbaru.");
        expect(button("Muat Ulang")).toBeTruthy();
        expect(headerActions()).toEqual([]);
    });
}
it("T17 AC9 Jadikan Default works on a legacy version", async () => {
    const legacy = legacyVersion({ slug });
    await load(legacy);
    service.setDefault.mockResolvedValueOnce({ ...legacy, is_default: true, version: legacy.version + 1 });
    click("Jadikan Default");
    await waitFor(() => expect(store.get(notificationAtom).title).toBe("Versi 1 sekarang menjadi default"));
    expectWrites(transitions[0], 1, legacy.version);
});
it("T17 AC10 an archive refused because the version became the default reloads it", async () => {
    await load(other);
    service.archive.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_IS_DEFAULT"));
    service.detail.mockResolvedValue({ ...other, is_default: true, version: 7 });
    click("Arsipkan");
    await screen.findByText("Default");
    expectAlert("Versi default tidak dapat diarsipkan.");
    // special-test BR6: the default without the mark keeps only "Jadikan Default Uji Khusus".
    expect(headerActions()).toEqual(["Jadikan Default Uji Khusus"]);
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it.each([["SAMPLING_STANDARD_NOT_PUBLISHED", "Jadikan Default", other], ["SAMPLING_STANDARD_NOT_ARCHIVED", "Pulihkan", archived]] as const)(
    "T17 %s reloads the version with a notice", async (code, trigger, from) => {
        await load(from);
        const send = trigger === "Pulihkan" ? service.restore : service.setDefault;
        send.mockRejectedValueOnce(refusal(409, code));
        service.detail.mockResolvedValue({ ...from, status: trigger === "Pulihkan" ? "PUBLISHED" : "ARCHIVED", version: 9 });
        click(trigger);
        await waitFor(() => expect(service.detail.mock.calls).toEqual([[slug], [slug]]));
        expectAlert("Status versi ini sudah berubah di sesi lain.");
    },
);

// special-test T20 (BR6). README → Acceptance criteria: "Uji Khusus AQL 1,0" holds the mark; "Kritis AQL 0,65" is PUBLISHED.
// These tests read only the header, the pills, and the notices; the matrix cells come from the AQL 1,0 fixture.
const specialSlug = "uji-khusus-aql-1";
const kritis = isoVersion(1, {
    ...other, name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2", is_special_default: false, special_default_slug: specialSlug,
});
const kritisMarked: ResponseQCSamplingStandardDTO = { ...kritis, is_special_default: true, special_default_slug: slug, version: 7 };
const unmarked: ResponseQCSamplingStandardDTO = { ...kritis, special_default_slug: null };
const markSpecial = { send: service.setSpecialDefault };
const markLabel = "Jadikan Default Uji Khusus";
const markToast = "Kritis AQL 0,65 ditetapkan sebagai default uji khusus";
const markTitle = "Jadikan Kritis AQL 0,65 default uji khusus?";
const markQuestion = () => screen.queryByRole("dialog", { name: markTitle });
const specialPill = () => within(screen.getByRole("banner")).queryByText("Default Uji Khusus");

it("T20 AC45 the first mark asks the confirmation with Jadikan Default Uji Khusus and Batal, and sends nothing yet", async () => {
    await load(unmarked);
    click(markLabel);
    const question = within(markQuestion()!);
    expect(question.getByText("Tanda ini bisa dipindah, tetapi tidak bisa dihapus.")).toBeTruthy();
    expect(question.getAllByRole("button").map(el => el.textContent).filter(text => text !== "Close")).toEqual(["Batal", markLabel]);
    expect(service.setSpecialDefault).not.toHaveBeenCalled();
});
it("T20 AC45 Batal closes the first-mark confirmation without a write", async () => {
    await load(unmarked);
    click(markLabel);
    fireEvent.click(within(markQuestion()!).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(markQuestion()).toBeNull());
    expect(specialPill()).toBeNull();
    expect(service.setSpecialDefault).not.toHaveBeenCalled();
});
it("T20 AC45 AC11 the confirmed first mark sends one request with the shown version and shows the pill", async () => {
    await load(unmarked);
    service.setSpecialDefault.mockResolvedValueOnce(kritisMarked);
    service.detail.mockResolvedValue(kritisMarked);
    click(markLabel);
    fireEvent.click(within(markQuestion()!).getByRole("button", { name: markLabel }));
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(markToast));
    await waitFor(() => expect(specialPill()).toBeTruthy());
    expect(markQuestion()).toBeNull();
    expect(headerActions()).toEqual(["Jadikan Default"]);
    expectWrites(markSpecial, 1, kritis.version);
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it("T20 AC45 AC11 a move of the mark from Uji Khusus AQL 1,0 asks nothing and shows the pill on Kritis AQL 0,65", async () => {
    await load(kritis);
    expect(specialPill()).toBeNull();
    service.setSpecialDefault.mockResolvedValueOnce(kritisMarked);
    service.detail.mockResolvedValue(kritisMarked);
    click(markLabel);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(markToast));
    await waitFor(() => expect(specialPill()).toBeTruthy());
    expect(headerActions()).toEqual(["Jadikan Default"]);
    expectWrites(markSpecial, 1, kritis.version);
});
it("T20 DS-B01 Jadikan Default stays the one primary; Jadikan Default Uji Khusus is outline", async () => {
    await load(kritis);
    expect(button("Jadikan Default").className).toContain("bg-primary");
    expect(button(markLabel).className).toContain("border");
    expect(button(markLabel).className).not.toContain("bg-primary");
});
it.each([["reader", reader], ["editor", editor]] as const)("T20 hides Jadikan Default Uji Khusus from the %s without qc:sampling-standard:publish", async (_name, who) => {
    store.set(currentUserAtom, who);
    await load(kritis);
    expect(screen.queryByRole("button", { name: markLabel })).toBeNull();
});
it.each([["draft", draft], ["archived", archived]] as const)("T20 offers no Jadikan Default Uji Khusus on the %s version", async (_name, version) => {
    await load(version);
    expect(screen.queryByRole("button", { name: markLabel })).toBeNull();
});
it("T20 a replay success after the mark moved on shows the current mark from special_default_slug", async () => {
    await load(kritis);
    service.setSpecialDefault.mockRejectedValueOnce(lost).mockResolvedValueOnce({ ...kritisMarked, replayed: true });
    // Another publisher moved the mark to "Uji Khusus AQL 1,0" after the first send.
    service.detail.mockResolvedValue({ ...kritis, version: 8, special_default_slug: specialSlug });
    click(markLabel);
    await waitFor(() => expectAlert(uncertain));
    click("Kirim Ulang");
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(markToast));
    await waitFor(() => expect(service.detail.mock.calls).toEqual([[slug], [slug]]));
    expect(specialPill()).toBeNull();
    expect(button(markLabel)).toBeTruthy();
    expectWrites(markSpecial, 2, kritis.version);
});
it("T20 DS-M07 a lost answer of the first mark keeps the outcome uncertain and resends the exact request", async () => {
    await load(unmarked);
    service.setSpecialDefault.mockRejectedValueOnce(lost);
    click(markLabel);
    fireEvent.click(within(markQuestion()!).getByRole("button", { name: markLabel }));
    await waitFor(() => expectAlert(uncertain));
    expect(markQuestion()).toBeNull();
    expect(headerActions()).toEqual([]);
    expect(specialPill()).toBeNull();
    service.setSpecialDefault.mockResolvedValueOnce({ ...kritisMarked, replayed: true });
    service.detail.mockResolvedValue(kritisMarked);
    click("Kirim Ulang");
    await waitFor(() => expect(store.get(notificationAtom).title).toBe(markToast));
    expect(markQuestion()).toBeNull();
    await waitFor(() => expect(specialPill()).toBeTruthy());
    expect(screen.queryByText(uncertain)).toBeNull();
    expectWrites(markSpecial, 2, kritis.version);
});
it("T20 DS-M07 a resend answered 429 keeps the outcome uncertain", async () => {
    await load(kritis);
    service.setSpecialDefault.mockRejectedValueOnce(lost).mockRejectedValueOnce(refusal(429, "TOO_MANY_REQUESTS"));
    click(markLabel);
    await waitFor(() => expectAlert(uncertain));
    click("Kirim Ulang");
    await waitFor(() => expect(service.setSpecialDefault).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button("Kirim Ulang").hasAttribute("disabled")).toBe(false));
    expectAlert(uncertain);
    expect(headerActions()).toEqual([]);
    expectWrites(markSpecial, 2, kritis.version);
});
it("T20 a confirmed mark whose reload fails shows the success and a reload action", async () => {
    await load(kritis);
    service.setSpecialDefault.mockResolvedValueOnce(kritisMarked);
    service.detail.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue(kritisMarked);
    click(markLabel);
    await screen.findByText(saved);
    expect(store.get(notificationAtom).title).toBe(markToast);
    expect(headerActions()).toEqual([]);
    click("Muat Ulang");
    await waitFor(() => expect(specialPill()).toBeTruthy());
    expect(screen.queryByText(saved)).toBeNull();
    expectWrites(markSpecial, 1, kritis.version);
});
it("T20 a definite refusal of the mark reads the version again", async () => {
    await load(kritis);
    service.setSpecialDefault.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_NOT_PUBLISHED"));
    service.detail.mockResolvedValue({ ...kritis, status: "ARCHIVED", version: 9 });
    click(markLabel);
    await waitFor(() => expect(service.detail.mock.calls).toEqual([[slug], [slug]]));
    expectAlert("Status versi ini sudah berubah di sesi lain.");
    expect(await screen.findByText("Arsip")).toBeTruthy();
});
it("T20 AC13 an archive refused because the version holds the mark reloads it with the reason", async () => {
    await load(kritis);
    service.archive.mockRejectedValueOnce(refusal(409, "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT"));
    service.detail.mockResolvedValue(kritisMarked);
    click("Arsipkan");
    await waitFor(() => expect(specialPill()).toBeTruthy());
    expectAlert("Versi default uji khusus tidak dapat diarsipkan.");
    expect(screen.queryByRole("button", { name: "Arsipkan" })).toBeNull();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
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
    await screen.findByRole("heading", { level: 1, name: draft.name });
    expect(screen.queryByText(saved)).toBeNull();
    expect(service.detail.mock.calls).toEqual([[slug], [slug]]);
});
it("T17 a newly created draft opens in display mode", async () => {
    markCreated();
    await load();
    expect(button("Ubah")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
});
it("F1 removes only the create marker from the current history entry", async () => {
    const href = versionPath + "?view=matrix#ranges";
    markCreated(href);
    const length = history.length;
    await load();
    await waitFor(() => expect(history.location.state).not.toHaveProperty("samplingStandardCreatedSlug"));
    expect(history.location.state).toHaveProperty("source", "list");
    expect(history.location.href).toBe(href);
    expect(history.length).toBe(length);
});
it("F1 shows the version published here in display mode when the same entry mounts again", async () => {
    markCreated();
    const first = await mount();
    await screen.findByRole("heading", { level: 1, name: draft.name });
    service.detail.mockResolvedValue(published);
    submit(publish);
    await screen.findByText("Default");
    expect(store.get(notificationAtom).title).toBe(publishToast);
    first.unmount();
    await mount();
    await screen.findByText("Terbit");
    expect(screen.queryByText(otherSession)).toBeNull();
    expectNoControls();
});
it("F1 shows the load error when a read fails on the next mount of the same entry", async () => {
    markCreated();
    const first = await mount();
    await screen.findByRole("heading", { level: 1, name: draft.name });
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
it("T17 a confirmed archive whose refresh fails shows the saved notice and retries only the read", async () => {
    await load(other);
    service.archive.mockResolvedValueOnce({ ...other, status: "ARCHIVED", version: 7 });
    service.detail.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValue({ ...other, status: "ARCHIVED", version: 7 });
    click("Arsipkan");
    await screen.findByText(saved);
    expect(store.get(notificationAtom).title).toBe("Kritis AQL 1,0 diarsipkan");
    expect(headerActions()).toEqual([]);
    click("Muat Ulang");
    await screen.findByText("Arsip");
    expect(screen.queryByText(saved)).toBeNull();
    expectWrites(transitions[1], 1, other.version);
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
        store.set(currentUserAtom, reader);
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
    act(() => client.setQueryData(samplingStandardKeys.detail(slug), { ...draft, version: 5 }));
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
