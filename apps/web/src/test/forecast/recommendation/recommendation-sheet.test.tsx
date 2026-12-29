// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import {
    ResponseRecommendationApprovePreviewSchema,
    ResponseRecommendationApproveSchema,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import {
    ResponseRecommendationUnitsSchema,
    type RecommendationUnitRefDTO,
    type ResponseRecommendationUnitsRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { recommendationKeys } from "@/features/forecast/recommendation/recommendation.queries";
import { notificationAtom } from "@/shared/store";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
// Radix Popover and Select call these in jsdom.
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

const permission = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, search, children, ...rest }: { to: string; params?: Record<string, string>; search?: Record<string, unknown>; children: ReactNode }) => {
        const path = Object.entries(params ?? {}).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);
        // The search of the target is printed, so a test reads the route parameters that the user would open.
        return <a href={path} data-search={JSON.stringify(search ?? {})} {...rest}>{children}</a>;
    },
}));

import { RecommendationMonthSheet } from "@/features/forecast/recommendation/components/recommendation-sheet";
import { isConfirmableEmpty } from "@/features/forecast/recommendation/components/recommendation-sheet-rows";
import { confirmedEmptyRow, draftRow, emptyRow, guid, legacyEmptyRow, sheetRow, staleRow, unitAt } from "./sheet-rows.fixtures";

const UNITS_PATH = "/forecast/recommendation/units";
const PREVIEW_PATH = "/purchase/po/recommendation-approval/preview";
const APPROVE_PATH = "/purchase/po/recommendation-approval/approve";
const CONFIRM_EMPTY_PATH = "/forecast/recommendation/confirm-empty";
const READ_MONTH = { month: 1, year: 2027 };
/** "Setujui 3 unit Rekomendasi?" for a batch, "Setujui Rekomendasi Prodev 4?" for one unit. */
const APPROVE_TITLE = /^Setujui .+\?$/;

// ─── fake server: one unit list that every tab, every page, and every action reads ──────────────────────────────────

type UnitsQuery = { months: string; filter: "ALL" | "READY" | "EMPTY" | "NOT_READY" | "DONE"; cursor?: string; limit: number };
type EntryBody = { mode: "SIGNED" | "EMPTY"; unit: RecommendationUnitRefDTO };
type ApproveBody = { units: EntryBody[]; grouping?: string; idempotency_key?: string };

let server: ResponseRecommendationUnitsRowDTO[];
let failUnits: (query: UnitsQuery) => boolean;

const isDone = (row: ResponseRecommendationUnitsRowDTO) => row.flow === "RECOMMENDATION" && (row.stage === "APPROVED" || row.stage === "CONFIRMED_EMPTY");
const TABS: Record<UnitsQuery["filter"], (row: ResponseRecommendationUnitsRowDTO) => boolean> = {
    ALL: () => true,
    READY: (row) => row.ready,
    EMPTY: isConfirmableEmpty,
    NOT_READY: (row) => !row.ready && !isDone(row) && !isConfirmableEmpty(row),
    DONE: isDone,
};

/** The wire carries JSON: a date arrives as an ISO string, never as a Date (L663, R5-F3). */
const wire = (answer: unknown): unknown => JSON.parse(JSON.stringify(answer));

function unitsAnswer(query: UnitsQuery) {
    const months = query.months.split(",");
    const scope = server.filter((row) => months.includes(`${row.unit.month}-${row.unit.year}`));
    const rows = scope.filter(TABS[query.filter]);
    const start = query.cursor ? Number(query.cursor) : 0;
    const end = start + query.limit;
    const count = (filter: UnitsQuery["filter"]) => scope.filter(TABS[filter]).length;
    return wire(ResponseRecommendationUnitsSchema.parse({
        units: rows.slice(start, end),
        next_cursor: end < rows.length ? String(end) : null,
        counts: { all: count("ALL"), ready: count("READY"), empty: count("EMPTY"), not_ready: count("NOT_READY"), done: count("DONE") },
    }));
}

const callsTo = (path: string) => api.apiFetch.mock.calls.filter(([called]) => called === path);
const unitsQueries = (): UnitsQuery[] => callsTo(UNITS_PATH).map(([, options]) => (options as { searchParams: UnitsQuery }).searchParams);
const bodyOf = (call: unknown[] | undefined): ApproveBody => (call?.[1] as { json: ApproveBody }).json;
const lastBody = (path: string): ApproveBody => bodyOf(callsTo(path).at(-1));
const keysOf = (body: ApproveBody) => body.units.map((entry) => entry.unit.key);
const entryModes = (body: ApproveBody) => body.units.map((entry) => entry.mode);

const previewOf = (body: ApproveBody) => wire(ResponseRecommendationApprovePreviewSchema.parse({
    unit_count: body.units.length, work_order_count: body.units.length * 5, merge_po_count: 1, separate_po_count: 1, grouping_required: false,
    empty_unit_count: 0, skipped: [], min_buy_notes: [],
}));
function approveAnswer(body: ApproveBody) {
    const signed = body.units.filter((entry) => entry.mode === "SIGNED");
    const empty = body.units.filter((entry) => entry.mode === "EMPTY");
    for (const entry of body.units) {
        const row = server.find((candidate) => candidate.unit.key === entry.unit.key);
        if (row) Object.assign(row, { stage: entry.mode === "SIGNED" ? "APPROVED" : "CONFIRMED_EMPTY", ready: false, empty: entry.mode === "EMPTY" });
    }
    return wire(ResponseRecommendationApproveSchema.parse({
        results: body.units.map((entry) => ({
            unit: entry.unit, label: `Prodev ${entry.unit.key.slice(-4)}`, result: entry.mode === "SIGNED" ? "APPROVED" : "CONFIRMED_EMPTY", cause: null, draft_pos: [],
        })),
        approved_count: signed.length, already_approved_count: 0, confirmed_empty_count: empty.length, draft_po_count: signed.length ? 1 : 0, skipped_count: 0, replayed: false,
    }));
}

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
    server = [];
    failUnits = () => false;
    api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
        if (path === UNITS_PATH) {
            if (failUnits(options!.searchParams!)) throw new ApiClientError(500, "INTERNAL", { code: "INTERNAL" });
            return unitsAnswer(options!.searchParams!);
        }
        if (path === PREVIEW_PATH) return previewOf(options!.json!);
        if (path === APPROVE_PATH) return approveAnswer(options!.json!);
        if (path === CONFIRM_EMPTY_PATH) {
            const units = options!.json!.units;
            return {
                results: units.map((entry) => ({ unit: entry.unit, label: `Prodev ${entry.unit.key.slice(-4)}`, result: "CONFIRMED_EMPTY", cause: null })),
                confirmed_empty_count: units.length, skipped_count: 0, replayed: false,
            };
        }
        if (path === "/me/signature") return { id: "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918", url: "https://files.example.com/sig.png", created_at: "2026-12-01T00:00:00.000Z" };
        throw new Error(`no handler for ${path}`);
    });
});

// ─── helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────

let store: ReturnType<typeof createStore>;
let client: QueryClient;
function renderSheet(readMonth = READ_MONTH, responsive = false) {
    store = createStore();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(<JotaiProvider store={store}><QueryClientProvider client={client}><RecommendationMonthSheet readMonth={readMonth} renderTrigger={responsive ? trigger => trigger : undefined} /></QueryClientProvider></JotaiProvider>);
}
const openSheet = async (name = "Persetujuan Bulan") => {
    fireEvent.click(screen.getByRole("button", { name }));
    return screen.findByRole("dialog", { name: "Persetujuan Rekomendasi" });
};
/** The Sheet is open and its first page is on screen. */
const loadedSheet = async (name = "Persetujuan Bulan") => {
    const sheet = await openSheet(name);
    await waitFor(() => expect(within(sheet).queryByLabelText("Memuat daftar unit")).toBeNull());
    return sheet;
};
const rowCheckbox = (label: string) => screen.getByRole("checkbox", { name: `Pilih ${label}` });
const select = (...labels: string[]) => labels.forEach((label) => fireEvent.click(rowCheckbox(label)));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const openTab = (name: string | RegExp) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
const approveDialog = async () => {
    const open = await screen.findByRole("dialog", { name: APPROVE_TITLE });
    await within(open).findByText(/Draft PO dibuat otomatis/, {}, { timeout: 8000 });
    return open;
};
const confirm = (name: string | RegExp = /^Setujui \(\d+\)$/) => button(name) as HTMLButtonElement;
const readyRows = (count: number, from = 1) => Array.from({ length: count }, (_, index) => sheetRow(from + index));
/** The approve call stores the first unit and skips the rest, so Hasil stays open while the refresh of the save runs (R6-F2). */
const holdHasilOpen = () => {
    const base = api.apiFetch.getMockImplementation()!;
    api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
        if (path !== APPROVE_PATH) return base(path, options);
        const units = options!.json!.units;
        return wire(ResponseRecommendationApproveSchema.parse({
            results: units.map((entry, index) => ({
                unit: entry.unit, label: `Prodev ${entry.unit.key.slice(-4)}`, result: index === 0 ? "APPROVED" : "SKIPPED", cause: index === 0 ? null : "SIGN_OFF_STALE", draft_pos: [],
            })),
            approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: units.length - 1, replayed: false,
        }));
    });
};

// ═══ Open, tabs, rows ═══════════════════════════════════════════════════════════════════════════════════════════════

describe("Sheet Persetujuan Bulan: open, tab counts, and rows (AC9, AC43c)", () => {
    test("the header button shows only for forecast:rm:approve", () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit"]);
        renderSheet();
        expect(screen.queryByRole("button", { name: "Persetujuan Bulan" })).toBeNull();
    });

    test("opens on the read month, tab Semua, 50 rows a page, and shows the counts of the server on the five tabs (AC9, AC43c)", async () => {
        server = [...readyRows(3), emptyRow(4), emptyRow(5), draftRow(6), draftRow(7), staleRow(8), sheetRow(9, { stage: "APPROVED", ready: false })];
        renderSheet();
        await loadedSheet();
        expect(unitsQueries()[0]).toEqual({ months: "1-2027", filter: "ALL", limit: 50 });
        for (const name of ["Semua (9)", "Siap (3)", "Kosong (2)", "Belum Siap (3)", "Selesai (1)"]) expect(screen.getByRole("tab", { name })).toBeTruthy();
        expect(screen.getByRole("tab", { name: "Semua (9)" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(9);
    });

    test("responsive selection only covers loaded rows and does not change the ready scope", async () => {
        server = readyRows(51);
        renderSheet(READ_MONTH, true);
        await loadedSheet("Persetujuan");
        expect(screen.getByText("50 dari 51 rekomendasi")).toBeTruthy();
        fireEvent.click(button("Pilih Semua"));
        expect(button("Setujui (50)")).toBeTruthy();
        expect(screen.getByText("51 rekomendasi siap")).toBeTruthy();
        fireEvent.click(button("Muat Lagi"));
        expect(await screen.findByText("51 rekomendasi")).toBeTruthy();
        expect(rowCheckbox("Prodev 51").getAttribute("aria-checked")).toBe("false");
        fireEvent.click(button("Batalkan"));
        expect(screen.getByText("0 dipilih")).toBeTruthy();
    });

    test("responsive empty confirmation explains which WOs count and the effect on Draft PO", async () => {
        server = [emptyRow(1)];
        renderSheet(READ_MONTH, true);
        await loadedSheet("Persetujuan");
        select("Prodev 1");
        fireEvent.click(button("Konfirmasi Kosong (1)"));
        const dialog = await screen.findByRole("dialog", { name: "Konfirmasi Prodev 1 kosong?" });
        expect(within(dialog).getByText("Tidak ada WO dengan jumlah di atas nol. Draft PO tidak akan dibuat.")).toBeTruthy();
    });

    test("the responsive RM sheet groups facts and keeps selected actions separate across tabs", async () => {
        permission.keys.add("prodev:read");
        server = [sheetRow(1, { draft_po_count: 2 }), draftRow(2)];
        renderSheet(READ_MONTH, true);
        await loadedSheet("Persetujuan");
        for (const name of ["Unit dan tahap", "WO dan Draft PO", "Tindak lanjut", "Dibuat oleh"]) {
            expect(screen.getByRole("columnheader", { name })).toBeTruthy();
        }
        const row = within(screen.getByRole("row", { name: /Prodev 1/ }));
        for (const text of ["Menunggu Persetujuan", "5 WO · 2 Draft PO", "2 Prioritas · 3 Nonprioritas", "Rina PPIC"]) {
            expect(row.getByText(text)).toBeTruthy();
        }
        expect(row.getByRole("link", { name: "Detail" })).toBeTruthy();
        expect(screen.getByText(/Pemilik: PPIC/)).toBeTruthy();
        expect(screen.getByText("1 rekomendasi siap")).toBeTruthy();
        fireEvent.click(button("Pilih Semua"));
        expect(screen.getByText("2 dipilih")).toBeTruthy();
        fireEvent.click(button("Batalkan"));
        expect(screen.getByText("0 dipilih")).toBeTruthy();
        select("Prodev 1");
        openTab("Belum Siap (1)");
        await screen.findByText("Prodev 2");
        expect(screen.getByText("1 dipilih")).toBeTruthy();
        const actions = within(screen.getByRole("group", { name: "Aksi unit terpilih" }));
        expect(actions.getByRole("button", { name: "Setujui (1)" }).getAttribute("aria-disabled")).toBe("false");
        expect(actions.queryByRole("button", { name: /Setujui Semua/ })).toBeNull();
        expect(button("Setujui Semua")).toBeTruthy();
        fireEvent.click(button("Batalkan"));
        expect(button("Setujui (0)").getAttribute("aria-disabled")).toBe("true");
        expect(button("Setujui Semua").getAttribute("aria-disabled")).toBe("false");
    });

    test("a row shows its label, stage, WO and Priority counts, the maker, and the Draft PO count", async () => {
        server = [sheetRow(1, { draft_po_count: 2 })];
        renderSheet();
        await loadedSheet();
        const row = screen.getByRole("row", { name: /Prodev 1/ });
        expect(within(row).getByText("Prodev 1")).toBeTruthy();
        expect(within(row).getByText("Menunggu Approval")).toBeTruthy();
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        const cell = (header: string) => within(row).getAllByRole("cell")[headers.indexOf(header)]?.textContent;
        expect(cell("WO")).toBe("5");
        expect(cell("Priority")).toBe("2");
        expect(cell("Non-Priority")).toBe("3");
        expect(cell("Draft PO")).toBe("2");
        expect(within(row).getByText("Rina PPIC")).toBeTruthy();
    });

    test("the cell Penghambat shows the first cause and a badge +n that opens every cause with its owner and action (BR24)", async () => {
        server = [draftRow(1, {
            blockers: [
                { cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" },
                { cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER" },
                { cause: "RATE_MISSING", owners: ["ADMIN_KURS"], action: "REFRESH_RATE" },
            ],
        })];
        renderSheet();
        await loadedSheet();
        const row = screen.getByRole("row", { name: /Prodev 1/ });
        expect(within(row).getByText("Belum diajukan PPIC")).toBeTruthy();
        fireEvent.click(within(row).getByRole("button", { name: "+2" }));
        const popover = await screen.findByRole("dialog", { name: "Semua penghambat" });
        expect(within(popover).getByText(/Supplier belum tersedia/)).toBeTruthy();
        expect(within(popover).getByText(/Pemilik: Purchase. Aksi: Atur supplier utama item./)).toBeTruthy();
        expect(within(popover).getByText(/Pemilik: Admin Kurs. Aksi: Perbarui kurs./)).toBeTruthy();
    });

    test("D3: one PO_OPEN_QTY over two PO lines opens a Rincian popover with the quantity of every line, not only line 0 (BR24)", async () => {
        const line = (open_qty: number, item_sku: string, unit_name: string) =>
            ({ po_slug: "po-12", po_number: "PO-0012", supplier_name: "PT Wangi", status: "ORDERED", open_qty, item_sku, unit_name });
        server = [sheetRow(1, {
            ready: false,
            blockers: [{ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: [line(10, "RM-010", "KG"), line(3, "RM-003", "PCS")] }],
        })];
        renderSheet();
        await loadedSheet();
        const row = screen.getByRole("row", { name: /Prodev 1/ });
        expect(within(row).getByText("PO berjalan: PO-0012 — PT Wangi")).toBeTruthy();
        expect(within(row).getByText(/Pemilik: Purchase. Aksi: Batalkan qty PO./)).toBeTruthy();
        fireEvent.click(within(row).getByRole("button", { name: "Rincian" }));
        const popover = await screen.findByRole("dialog", { name: "Semua penghambat" });
        expect(within(popover).getByText("RM-010: 10 KG")).toBeTruthy();
        expect(within(popover).getByText("RM-003: 3 PCS")).toBeTruthy();
    });

    test("a legacy row shows its old stage and 'alur lama', can be selected, and is never counted as ready", async () => {
        server = [sheetRow(1, { flow: "LEGACY", stage: "DIAJUKAN", legacy_finished: false, ready: false, blockers: [{ cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "NO_ACTION" }] })];
        renderSheet();
        await loadedSheet();
        const row = screen.getByRole("row", { name: /Prodev 1/ });
        expect(within(row).getByText("Diajukan (alur lama)")).toBeTruthy();
        select("Prodev 1");
        expect(screen.getByText("1 dipilih")).toBeTruthy();
        expect(confirm().getAttribute("aria-disabled")).toBe("true");
    });

    test("a tab reads its own filter from the server and shows its empty text", async () => {
        server = [draftRow(1)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        expect(await screen.findByText("Tidak ada unit siap")).toBeTruthy();
        expect(unitsQueries().at(-1)).toEqual({ months: "1-2027", filter: "READY", limit: 50 });
    });

    // QA1-F15 (Q11): ui.md → States, Sheet row. Siap and Kosong render their text in the tests above and below.
    test.each([
        { tab: /^Semua/, filter: "ALL", text: "Tidak ada unit", units: [] as ResponseRecommendationUnitsRowDTO[] },
        { tab: /^Belum Siap/, filter: "NOT_READY", text: "Tidak ada unit belum siap", units: [sheetRow(1)] },
        { tab: /^Selesai/, filter: "DONE", text: "Belum ada unit selesai", units: [sheetRow(1)] },
    ])("the tab $filter shows its empty text when the server lists no unit for it", async ({ tab, filter, text, units }) => {
        server = units;
        renderSheet();
        await loadedSheet();
        if (filter !== "ALL") openTab(tab);
        expect(await screen.findByText(text)).toBeTruthy();
        expect(unitsQueries().at(-1)).toEqual({ months: "1-2027", filter, limit: 50 });
    });

    test("a failed list shows the Alert with 'Coba Lagi', which reads again", async () => {
        server = readyRows(2);
        failUnits = () => true;
        renderSheet();
        await openSheet();
        expect(await screen.findByText("Daftar unit tidak dapat dimuat")).toBeTruthy();
        failUnits = () => false;
        fireEvent.click(button("Coba Lagi"));
        expect(await screen.findByRole("checkbox", { name: "Pilih Prodev 1" })).toBeTruthy();
    });
});

// ═══ Append list (AC43) ═════════════════════════════════════════════════════════════════════════════════════════════

describe("Sheet: the append list 'Muat lebih banyak' (AC43, A26)", () => {
    test("appends the next page with the cursor of the first answer, keeps the rows, and hides the button at the end", async () => {
        server = readyRows(120);
        renderSheet();
        await loadedSheet();
        expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(50);
        fireEvent.click(button("Muat lebih banyak"));
        await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(100));
        expect(unitsQueries().map((query) => query.cursor)).toEqual([undefined, "50"]);
        fireEvent.click(button("Muat lebih banyak"));
        await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(120));
        expect(unitsQueries().map((query) => query.cursor)).toEqual([undefined, "50", "100"]);
        expect(screen.queryByRole("button", { name: "Muat lebih banyak" })).toBeNull();
    });

    test("a failed next page keeps the loaded rows and shows 'Muat lebih banyak' again with a row-level Alert", async () => {
        server = readyRows(80);
        renderSheet();
        await loadedSheet();
        failUnits = (query) => query.cursor === "50";
        fireEvent.click(button("Muat lebih banyak"));
        expect(await screen.findByText("Halaman berikutnya tidak dapat dimuat")).toBeTruthy();
        expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(50);
        expect(button("Muat lebih banyak")).toBeTruthy();
    });
});

// ═══ Bulk buttons: conditions and reasons ═══════════════════════════════════════════════════════════════════════════

describe("Sheet: the four bulk buttons, their conditions and their reasons (DS-G05, AC61)", () => {
    test("with no selection 'Setujui (0)', 'Tolak (0)', and 'Konfirmasi Kosong (0)' are disabled and say 'Pilih unit dulu' when tried", async () => {
        server = readyRows(2);
        renderSheet();
        await loadedSheet();
        for (const name of ["Setujui (0)", "Tolak (0)", "Konfirmasi Kosong (0)"]) expect(button(name).getAttribute("aria-disabled")).toBe("true");
        fireEvent.click(button("Tolak (0)"));
        expect(screen.getByText("Pilih unit dulu")).toBeTruthy();
        expect(screen.queryByRole("dialog", { name: /Tolak/ })).toBeNull();
    });

    test("the reason line names the button that the user points at", async () => {
        server = [draftRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        fireEvent.mouseEnter(button("Setujui (0)"));
        expect(screen.getByText("Pilih unit yang siap disetujui")).toBeTruthy();
        fireEvent.mouseEnter(button("Tolak (0)"));
        expect(screen.getByText("Pilih unit yang menunggu approval")).toBeTruthy();
        fireEvent.mouseEnter(button("Konfirmasi Kosong (0)"));
        expect(screen.getByText("Pilih unit kosong")).toBeTruthy();
    });

    test("AC61: one legacy empty unit gives 'Unit lama diselesaikan di alur lama', not 'hanya untuk satu bulan'", async () => {
        server = [legacyEmptyRow(1)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        // QA1-F11: with only a legacy empty unit selected the button is disabled (the count 0), and a click opens no dialog.
        expect(button("Konfirmasi Kosong (0)").getAttribute("aria-disabled")).toBe("true");
        fireEvent.click(button("Konfirmasi Kosong (0)"));
        expect(screen.getByText("Unit lama diselesaikan di alur lama")).toBeTruthy();
        expect(screen.queryByText("Konfirmasi Kosong hanya untuk satu bulan")).toBeNull();
        // The Sheet is the only dialog on screen: no confirm dialog of "Konfirmasi Kosong" opened.
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        expect(screen.queryByRole("dialog", { name: /^Konfirmasi .+ kosong/ })).toBeNull();
    });

    test("AC61: new-flow empty units of January and February give 'Konfirmasi Kosong hanya untuk satu bulan'", async () => {
        server = [emptyRow(1), emptyRow(2, { unit: unitAt(2, 2) })];
        renderSheet();
        await openSheet();
        // The second month joins the Sheet through the filter "Bulan" (the selection stays when the months change).
        await waitFor(() => expect(screen.getByRole("checkbox", { name: "Pilih Prodev 1" })).toBeTruthy());
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(screen.getByRole("checkbox", { name: "Pilih Prodev 2" })).toBeTruthy());
        select("Prodev 1", "Prodev 2");
        fireEvent.click(button(/^Konfirmasi Kosong \(\d+\)$/));
        expect(screen.getByText("Konfirmasi Kosong hanya untuk satu bulan")).toBeTruthy();
    });

    test("AC61: a legacy empty unit and one new-flow empty unit of one month give an enabled 'Konfirmasi Kosong (1)'", async () => {
        server = [legacyEmptyRow(1), emptyRow(2)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2");
        expect(button("Konfirmasi Kosong (1)").getAttribute("aria-disabled")).not.toBe("true");
    });

    test("'Setujui Semua yang Siap' never says 'Pilih unit dulu': with counts.ready 0 it says 'Tidak ada unit siap'", async () => {
        server = [draftRow(1)];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button("Setujui Semua yang Siap (0)"));
        expect(screen.getByText("Tidak ada unit siap")).toBeTruthy();
        expect(screen.queryByText("Pilih unit dulu")).toBeNull();
    });
});

// ═══ Setujui (n): the selection (AC9, AC43c) ════════════════════════════════════════════════════════════════════════

describe("Sheet: Setujui (n) takes the selected rows and reads no unit list (AC9, AC43c)", () => {
    test("AC9: 3 ready, 1 empty, and 1 DRAFT unit selected: the DRAFT unit is named 'Belum diajukan PPIC', the box shows unchecked, and the tick adds the empty unit", async () => {
        server = [...readyRows(3), emptyRow(4), draftRow(5)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2", "Prodev 3", "Prodev 4", "Prodev 5");
        const readsBefore = unitsQueries().length;
        fireEvent.click(confirm("Setujui (3)"));
        const open = await approveDialog();
        expect(unitsQueries()).toHaveLength(readsBefore); // the dialog open sends no unit read
        expect(within(open).getByText("Prodev 5: Belum diajukan PPIC")).toBeTruthy();
        const box = within(open).getByRole("checkbox", { name: "Konfirmasi juga 1 unit kosong" });
        expect(box.getAttribute("aria-checked")).toBe("false");
        expect(entryModes(lastBody(PREVIEW_PATH))).toEqual(["SIGNED", "SIGNED", "SIGNED"]);

        fireEvent.click(box);
        await waitFor(() => expect(entryModes(lastBody(PREVIEW_PATH))).toEqual(["EMPTY", "SIGNED", "SIGNED", "SIGNED"]));
        await waitFor(() => expect(within(open).getByRole("button", { name: "Setujui (4)" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (4)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        expect(entryModes(lastBody(APPROVE_PATH))).toEqual(["EMPTY", "SIGNED", "SIGNED", "SIGNED"]);
        expect(unitsQueries().every((query) => query.filter === "ALL")).toBe(true);
    });

    test("AC43c: the box counts only the new-flow empty unit when the selection also holds a legacy empty unit and a confirmed one", async () => {
        server = [legacyEmptyRow(1), confirmedEmptyRow(2), emptyRow(3), sheetRow(4)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2", "Prodev 3", "Prodev 4");
        fireEvent.click(confirm("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 1 unit kosong" }));
        await waitFor(() => expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(3), guid(4)]));
        expect(entryModes(lastBody(PREVIEW_PATH))).toEqual(["EMPTY", "SIGNED"]);
    });

    test("AC43c: the tab Kosong and the Konfirmasi Kosong dialog count only the new-flow empty unit", async () => {
        server = [legacyEmptyRow(1), confirmedEmptyRow(2), emptyRow(3), sheetRow(4)];
        renderSheet();
        await loadedSheet();
        expect(screen.getByRole("tab", { name: "Kosong (1)" })).toBeTruthy();
        select("Prodev 1", "Prodev 2", "Prodev 3");
        fireEvent.click(button("Konfirmasi Kosong (1)"));
        const open = await screen.findByRole("dialog", { name: "Konfirmasi Prodev 3 kosong?" });
        fireEvent.click(within(open).getByRole("button", { name: "Konfirmasi Kosong" }));
        await waitFor(() => expect(callsTo(CONFIRM_EMPTY_PATH)).toHaveLength(1));
        expect(keysOf(lastBody(CONFIRM_EMPTY_PATH))).toEqual([guid(3)]);
    });

    test("Tolak (n) opens the Tolak dialog for the selected units in Menunggu Approval", async () => {
        server = [sheetRow(1), staleRow(2), draftRow(3)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2", "Prodev 3");
        fireEvent.click(button("Tolak (2)"));
        expect(await screen.findByRole("dialog", { name: "Tolak 2 unit Rekomendasi?" })).toBeTruthy();
    });

    test("the filter Bulan keeps the selection when the months change", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("1-2027,2-2027"));
        expect(await screen.findByText("1 dipilih")).toBeTruthy();
    });
});

// ═══ Setujui Semua yang Siap: the server list (AC43, AC43c) ═════════════════════════════════════════════════════════

describe("Sheet: Setujui Semua yang Siap reads the ready units from the server in pages (AC43, AC43c)", () => {
    test("AC43 (P4-R3-F7): 201 ready units of 5 WOs: the first request holds 200 units, the dialog shows the unit that waits, the second action sends the last unit", async () => {
        server = readyRows(201);
        renderSheet();
        await loadedSheet();
        expect(screen.getAllByRole("checkbox", { name: /^Pilih Prodev/ })).toHaveLength(50); // one loaded Sheet page
        fireEvent.click(button("Setujui Semua yang Siap (201)"));
        const open = await approveDialog();

        expect(within(open).getByText("1 unit siap menunggu aksi berikutnya")).toBeTruthy();
        const dialogReads = unitsQueries().filter((query) => query.filter === "READY");
        expect(dialogReads.map((query) => query.cursor)).toEqual([undefined, "50", "100", "150", "200"]);
        expect(keysOf(lastBody(PREVIEW_PATH))).toHaveLength(200);
        await waitFor(() => expect(within(open).getByRole("button", { name: "Setujui (200)" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (200)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        expect(lastBody(APPROVE_PATH).units).toHaveLength(200);
        await waitFor(() => expect(screen.queryByRole("dialog", { name: APPROVE_TITLE })).toBeNull());
        expect(store.get(notificationAtom).message).toContain("200 unit disetujui");

        // The second action: the list is read again and holds the last unit only.
        const last = guid(201);
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (1)" }));
        const second = await approveDialog();
        expect(within(second).queryByText(/menunggu aksi berikutnya/)).toBeNull();
        await waitFor(() => expect(within(second).getByRole("button", { name: "Setujui (1)" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(second).getByRole("button", { name: "Setujui (1)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(2));
        expect(keysOf(lastBody(APPROVE_PATH))).toEqual([last]);
    }, 30_000);

    test("AC43c (P4-R6-F5): with 200 stale units on the server, the batch fills from filter=READY and holds no stale unit", async () => {
        server = [...Array.from({ length: 200 }, (_, index) => staleRow(index + 1)), ...readyRows(3, 201)];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button("Setujui Semua yang Siap (3)"));
        await approveDialog();
        expect(unitsQueries().some((query) => query.filter === "READY")).toBe(true);
        expect(keysOf(lastBody(PREVIEW_PATH)).some((key) => Number(key.slice(-12)) <= 200)).toBe(false);
        expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(201), guid(202), guid(203)]);
    }, 30_000);

    test("AC43c (P4-R6-F5): the box counts the empty units of the server list and the entries come from filter=EMPTY over every page, also the unit of the second page", async () => {
        server = [...Array.from({ length: 51 }, (_, index) => emptyRow(index + 1)), legacyEmptyRow(900), confirmedEmptyRow(901), sheetRow(1000)];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button("Setujui Semua yang Siap (1)"));
        const open = await approveDialog();
        const box = await within(open).findByRole("checkbox", { name: "Konfirmasi juga 51 unit kosong" });
        const emptyReads = unitsQueries().filter((query) => query.filter === "EMPTY");
        expect(emptyReads).toEqual([
            { months: "1-2027", filter: "EMPTY", limit: 50 },
            { months: "1-2027", filter: "EMPTY", limit: 50, cursor: "50" },
        ]);
        fireEvent.click(box);
        await waitFor(() => expect(lastBody(PREVIEW_PATH).units).toHaveLength(52));
        const body = lastBody(PREVIEW_PATH);
        expect(entryModes(body).filter((mode) => mode === "EMPTY")).toHaveLength(51);
        expect(keysOf(body)).toContain(guid(51)); // the empty unit that sits only on the second page
        expect(keysOf(body)).not.toContain(guid(900));
        expect(keysOf(body)).not.toContain(guid(901));
        expect(body.units.at(-1)).toMatchObject({ mode: "SIGNED", unit: { key: guid(1000) } });
    }, 30_000);

    test("a month change in the dialog reads the ready units of the chosen months again", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(screen.getByRole("checkbox", { name: "Pilih Prodev 2" })).toBeTruthy());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(1), guid(2)]);
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(unitsQueries().some((query) => query.months === "1-2027" && query.filter === "READY")).toBe(true));
    }, 30_000);
});

// ═══ T61 r1 (R3-R1-F1, F4, F5, F6, F7, F8, F9, F11, F12; R2-R1-F8, F10) ═════════════════════════════════════════════

describe("Sheet after T61 r1: act-as, counts, selection, order", () => {
    test("R3-R1-F1: under act-as the four bulk buttons are held with their reason, and no dialog opens", async () => {
        server = readyRows(2);
        renderSheet();
        const sheet = await loadedSheet();
        select("Prodev 1");
        act(() => { store.set(actAsTokenAtom, "act-as-token"); });

        for (const name of [/^Setujui \(/, /^Tolak \(/, /^Konfirmasi Kosong \(/, /^Setujui Semua yang Siap \(/]) {
            expect(button(name).getAttribute("aria-disabled")).toBe("true");
            fireEvent.click(button(name));
            expect(within(sheet).getByText("Tidak bisa dilakukan saat act-as")).toBeTruthy();
        }
        expect(screen.queryByRole("dialog", { name: /^(Setujui|Tolak|Konfirmasi)/ })).toBeNull();
        expect(rowCheckbox("Prodev 1")).toBeTruthy();
    });

    test("R3-R1-F4: the count of Setujui Semua yang Siap belongs to the months on screen; a failed read of the new month holds the action", async () => {
        server = [sheetRow(1), sheetRow(2), sheetRow(3)];
        renderSheet();
        await loadedSheet();
        expect(button("Setujui Semua yang Siap (3)")).toBeTruthy();
        failUnits = (query) => query.months === "2-2027";

        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("1-2027,2-2027"));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));
        await screen.findByText("Daftar unit tidak dapat dimuat");

        const all = button(/^Setujui Semua yang Siap/);
        expect(all.textContent).not.toContain("(3)");
        expect(all.getAttribute("aria-disabled")).toBe("true");
    });

    test("R3-R1-F5: a selected unit that the server no longer lists after a reload leaves the action, and the Sheet says so", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        select("Prodev 1");
        expect(button("Setujui (1)").getAttribute("aria-disabled")).toBe("false");

        Object.assign(server[0]!, { stage: "APPROVED", ready: false });
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });

        await waitFor(() => expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true"));
        expect(button(/^Tolak \(/).getAttribute("aria-disabled")).toBe("true");
        expect(screen.getByText("1 pilihan tidak lagi ada di daftar. Pilih lagi bila perlu.")).toBeTruthy();
    });

    test("R3-R1-F6, R2-R1-F8: Setujui (n) sends the selected units in table order whatever the order of the ticks", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        select("Prodev 2", "Prodev 1");
        fireEvent.click(button("Setujui (2)"));
        await approveDialog();

        expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(1), guid(2)]);
    });

    test("R3-R1-F6: Tolak (n) sends the selected units in table order whatever the order of the ticks", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        select("Prodev 2", "Prodev 1");
        fireEvent.click(button("Tolak (2)"));
        const open = await screen.findByRole("dialog", { name: "Tolak 2 unit Rekomendasi?" });
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        fireEvent.click(within(open).getByRole("button", { name: "Tolak" }));

        await waitFor(() => expect(callsTo("/forecast/recommendation/reject")).toHaveLength(1));
        expect(keysOf(lastBody("/forecast/recommendation/reject"))).toEqual([guid(1), guid(2)]);
    });
});

describe("Sheet after T61 r1: months and dialogs", () => {
    test("R3-R1-F7: a failed read in Setujui Semua yang Siap keeps the chosen months when the user retries", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(screen.getByRole("checkbox", { name: "Pilih Prodev 2" })).toBeTruthy());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        failUnits = (query) => query.months === "1-2027" && query.filter === "READY";
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        await screen.findByText("Daftar unit tidak dapat dimuat");

        failUnits = () => false;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        const again = await screen.findByRole("dialog", { name: APPROVE_TITLE });

        // T61 r4 (R4-F3): the dialog stays mounted during the retry, so the test waits for the state after the read, not the dialog.
        expect(await within(again).findByText("Perbarui pratinjau dulu")).toBeTruthy();
        expect(within(again).getByRole("checkbox", { name: "Januari 2027" }).getAttribute("aria-checked")).toBe("true");
        expect(within(again).getByRole("checkbox", { name: "Februari 2027" }).getAttribute("aria-checked")).toBe("false");
        // T61 r2 (R3-R2-F4, ui.md:189): the new scope still needs its "Perbarui Pratinjau" after a failed read.
        expect(within(again).getByRole("button", { name: /^Setujui \(/ }).hasAttribute("disabled")).toBe(true);
    });

    test("R3-R1-F8: the Sheet opens on the month that the screen shows now, also after the period changed before the first open", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        const view = renderSheet();
        view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}><RecommendationMonthSheet readMonth={{ month: 2, year: 2027 }} /></QueryClientProvider></JotaiProvider>);
        await loadedSheet();

        expect(unitsQueries().at(-1)?.months).toBe("2-2027");
        expect(screen.getByRole("button", { name: /^Bulan: Februari 2027/ })).toBeTruthy();
    });

    test("R3-R1-F9: from December 2100 the filter offers no month of 2101", async () => {
        server = [];
        renderSheet({ month: 12, year: 2100 });
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));

        expect(await screen.findByRole("checkbox", { name: "Desember 2100" })).toBeTruthy();
        expect(screen.queryByRole("checkbox", { name: /2101/ })).toBeNull();
    });

    test("R3-R1-F11: a row with one blocker shows its owner and action, and 'Buka' opens the screen of the unit for a reader of that screen", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
        server = [staleRow(1)];
        renderSheet();
        await loadedSheet();

        const row = rowCheckbox("Prodev 1").closest("tr") as HTMLElement;
        expect(within(row).getByText(/Pemilik: PPIC/)).toBeTruthy();
        expect(within(row).queryByRole("link", { name: "Buka" })).toBeNull();
    });

    test("R3-R1-F11: 'Buka' shows for a reader of the screen of the unit", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve", "prodev:read"]);
        server = [sheetRow(1)];
        renderSheet();
        await loadedSheet();

        const row = rowCheckbox("Prodev 1").closest("tr") as HTMLElement;
        expect(within(row).getByRole("link", { name: "Buka" }).getAttribute("href")).toContain(`/prodev/${guid(1)}`);
    });

    test("R3-R1-F12: Tolak with 3 selected units and 2 waiting for approval says '1 dari 3 unit dilewati' with the unit and its cause", async () => {
        server = [sheetRow(1), sheetRow(2), draftRow(3)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2", "Prodev 3");
        fireEvent.click(button("Tolak (2)"));
        const open = await screen.findByRole("dialog", { name: "Tolak 2 unit Rekomendasi?" });

        expect(within(open).getByText("1 dari 3 unit dilewati")).toBeTruthy();
        expect(within(open).getByText("Prodev 3: Belum diajukan PPIC")).toBeTruthy();
    });

    test("R3-R1-F12: Konfirmasi Kosong says how many units it skips and why", async () => {
        server = [emptyRow(1), legacyEmptyRow(2), sheetRow(3)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2", "Prodev 3");
        fireEvent.click(button("Konfirmasi Kosong (1)"));
        const open = await screen.findByRole("dialog", { name: /^Konfirmasi .+ kosong/ });

        expect(within(open).getByText("2 dari 3 unit dilewati")).toBeTruthy();
    });

    test("R2-R1-F10: Setujui of one unit from the Sheet, refused 422 on supplier, keeps the item rows in view", async () => {
        server = [sheetRow(1)];
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH) {
                throw new ApiClientError(422, "RECOMMENDATION_SUPPLIER_MISSING", {
                    code: "RECOMMENDATION_SUPPLIER_MISSING",
                    details: { rows: [{ item_id: "4a1b2c3d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] },
                });
            }
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        fireEvent.click(button("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));

        expect(await within(open).findByText("RM-005 (Bibit Melati) — Supplier belum tersedia")).toBeTruthy();
        expect(screen.getByRole("dialog", { name: APPROVE_TITLE })).toBeTruthy();
    });
});

// ═══ T61 r2 (R2-R2-F1, F5, F8; R3-R2-F1, F2, F3, F5, F6) ═══════════════════════════════════════════════════════════

describe("Sheet after T61 r2", () => {
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));

    test("R2-R2-F1: a failed re-read of the ready list keeps Setujui Semua open with Kirim Ulang and its close confirmation", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH) {
                approves += 1;
                if (approves === 1) throw lostAnswer();
            }
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });

        failUnits = (query) => query.filter === "READY";
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });

        const still = await screen.findByRole("dialog", { name: APPROVE_TITLE });
        expect(within(still).getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect(within(still).getByText("Daftar unit tidak dapat dimuat")).toBeTruthy();
        fireEvent.click(within(still).getByRole("button", { name: "Tutup" }));
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
    });

    test("R2-R2-F5, R3-R2-F3: a selected unit of another month, out of view, still goes first by the order of the server", async () => {
        server = [sheetRow(1, { work_order_count: 1500 }), sheetRow(2, { unit: unitAt(2, 2), work_order_count: 1500 })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        select("Prodev 1", "Prodev 2");
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat daftar unit")).toBeNull());

        fireEvent.click(button("Setujui (2)"));
        await approveDialog();

        expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(1)]);
    });

    test("R3-R2-F2: a unit that a reload proved gone stays out of the actions after a change of tab", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        select("Prodev 1");
        Object.assign(server[0]!, { stage: "APPROVED", ready: false });
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await waitFor(() => expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true"));

        openTab(/^Kosong/);
        await waitFor(() => expect(screen.getByText("Tidak ada unit kosong")).toBeTruthy());

        expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true");
        expect(button(/^Tolak \(/).getAttribute("aria-disabled")).toBe("true");
    });

    test("R3-R2-F2: a unit that an insertion pushed to the next page is held as unverified, and is usable again when it loads", async () => {
        server = readyRows(60);
        renderSheet();
        await loadedSheet();
        select("Prodev 50");
        server.unshift(sheetRow(900));
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });

        await waitFor(() => expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true"));
        expect(screen.getByText("1 pilihan belum terverifikasi. Muat lebih banyak untuk memeriksanya.")).toBeTruthy();

        fireEvent.click(await screen.findByRole("button", { name: "Muat lebih banyak" }));
        await waitFor(() => expect(button("Setujui (1)").getAttribute("aria-disabled")).toBe("false"));
    });

    // T61 r3 (S2-R3-F1, BR8, BR13, FD05): the proof is per unit and crosses tabs; the newest row of a unit judges each action.
    test("S2-R3-F1: an unverified unit stays held after a change of tab, and the old snapshot never revives it", async () => {
        server = readyRows(60);
        renderSheet();
        await loadedSheet();
        select("Prodev 50");
        server.unshift(sheetRow(900));
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await screen.findByText("1 pilihan belum terverifikasi. Muat lebih banyak untuk memeriksanya.");

        openTab(/^Kosong/);
        await waitFor(() => expect(screen.getByText("Tidak ada unit kosong")).toBeTruthy());

        expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true");
        expect(button(/^Tolak \(/).getAttribute("aria-disabled")).toBe("true");
    });

    test("S2-R3-F1: a unit that left Siap but still waits for approval is judged by its newest row in Belum Siap", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        select("Prodev 1");
        server[0] = staleRow(1);
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await waitFor(() => expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true"));

        openTab(/^Belum Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());

        expect(button("Tolak (1)").getAttribute("aria-disabled")).toBe("false");
        expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true");
    });

    test("S2-R3-F3: the note of gone units ends when the actions clear the selection", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        select("Prodev 1");
        Object.assign(server[0]!, { stage: "APPROVED", ready: false });
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await screen.findByText("1 pilihan tidak lagi ada di daftar. Pilih lagi bila perlu.");

        select("Prodev 2");
        fireEvent.click(button("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: APPROVE_TITLE })).toBeNull());

        expect(screen.queryByText(/pilihan tidak lagi ada di daftar/)).toBeNull();
    });

    // S2-R3-F2: the last confirmed preview scope survives the remount of the dialog after a failed read.
    test("S2-R3-F2: coming back to the first scope after a failed read still needs Perbarui Pratinjau", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(within(open).getByRole("button", { name: "Perbarui Pratinjau" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(open).getByRole("button", { name: "Perbarui Pratinjau" }));
        await waitFor(() => expect(within(open).getByRole("button", { name: /^Setujui \(1\)$/ }).hasAttribute("disabled")).toBe(false));

        failUnits = (query) => query.filter === "READY" && query.months === "1-2027,2-2027";
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        await screen.findByText("Daftar unit tidak dapat dimuat");
        failUnits = () => false;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        const again = await screen.findByRole("dialog", { name: APPROVE_TITLE });

        // T61 r4 (R4-F3): wait for the message that follows the read, then check that Setujui stays off.
        expect(await within(again).findByText("Perbarui pratinjau dulu")).toBeTruthy();
        expect(within(again).getByRole("button", { name: /^Setujui \(/ }).hasAttribute("disabled")).toBe(true);
    });

    // T61 r4 (R4-F5, S1-R3-F1): the read fails before the first send; a new send is held and nothing leaves.
    test("R4-F5: with the ready list unreadable before the first send, Setujui is off and no approve is sent", async () => {
        server = readyRows(2);
        renderSheet();
        await loadedSheet();
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();

        failUnits = (query) => query.filter === "READY";
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await within(open).findByText("Daftar unit tidak dapat dimuat");

        const confirmButton = within(open).getByRole("button", { name: /^Setujui \(/ });
        expect(confirmButton.hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Daftar unit gagal dimuat")).toBeTruthy();
        fireEvent.click(confirmButton);
        expect(callsTo(APPROVE_PATH)).toHaveLength(0);
    });

    // T61 r4 (R4-F1, BR8, BR13): a reload moves the unit to another tab; the stored row follows it, so no later tab uses the old row.
    test("R4-F1: Siap, then Belum Siap, then Kosong never falls back to the first row of the selection", async () => {
        server = [sheetRow(1), sheetRow(2)];
        renderSheet();
        await loadedSheet();
        openTab(/^Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        select("Prodev 1");
        const newest = "b".repeat(64);
        server[0] = staleRow(1, { fingerprint: newest });
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await waitFor(() => expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true"));
        openTab(/^Belum Siap/);
        await waitFor(() => expect(rowCheckbox("Prodev 1")).toBeTruthy());
        expect(button("Tolak (1)").getAttribute("aria-disabled")).toBe("false");

        openTab(/^Kosong/);
        await waitFor(() => expect(screen.getByText("Tidak ada unit kosong")).toBeTruthy());

        expect(button(/^Setujui \(/).getAttribute("aria-disabled")).toBe("true");
        fireEvent.click(button("Tolak (1)"));
        const open = await screen.findByRole("dialog", { name: "Tolak Rekomendasi Prodev 1?" });
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        fireEvent.click(within(open).getByRole("button", { name: "Tolak" }));
        await waitFor(() => expect(callsTo("/forecast/recommendation/reject")).toHaveLength(1));
        expect(bodyOf(callsTo("/forecast/recommendation/reject")[0]).units[0]).toMatchObject({ fingerprint: newest });
    });

    // S1-R3-F1: after the failed read, Kirim Ulang answers with a mixed result; Hasil must show, not the error dialog.
    test("S1-R3-F1: a mixed replay result stays in Hasil while the ready list is still unreadable, and a new send is held", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path !== APPROVE_PATH) return base(path, options);
            approves += 1;
            if (approves === 1) throw new ApiOutcomeUnknownError("network", new TypeError("offline"));
            const units = options!.json!.units;
            return ResponseRecommendationApproveSchema.parse({
                results: [
                    { unit: units[0]!.unit, label: "Prodev 1", result: "APPROVED", cause: null, draft_pos: [] },
                    { unit: units[1]!.unit, label: "Prodev 2", result: "SKIPPED", cause: "SIGN_OFF_STALE", draft_pos: [] },
                ],
                approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: 1, replayed: true,
            });
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });
        failUnits = (query) => query.filter === "READY";
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await within(await screen.findByRole("dialog", { name: APPROVE_TITLE })).findByText("Daftar unit tidak dapat dimuat");

        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Kirim Ulang" }));

        const hasil = await screen.findByRole("dialog", { name: "Hasil" });
        expect(within(hasil).getByText("Prodev 2")).toBeTruthy();
        expect(within(hasil).getByText("Isi berubah setelah diajukan")).toBeTruthy();
    });

    // T61 r5 (R5-F1): the Sheet tracks no page time. The server refuses a stale fingerprint (BR7, BR8, BR13); the Sheet shows the cause and reads the list again.
    test("R5-F1: a 409 SIGN_OFF_STALE for the one selected unit shows its cause, and Muat Ulang reads the list again", async () => {
        server = readyRows(1);
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH) throw new ApiClientError(409, "SIGN_OFF_STALE", { code: "SIGN_OFF_STALE" });
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        fireEvent.click(button("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));

        expect(await within(open).findByText("Rekomendasi sudah berubah. Muat ulang data.")).toBeTruthy();
        const before = callsTo(UNITS_PATH).length;
        fireEvent.click(within(open).getByRole("button", { name: "Muat Ulang" }));

        await waitFor(() => expect(callsTo(UNITS_PATH).length).toBeGreaterThan(before));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Setujui/ })).toBeNull());
    });

    test("R5-F1: a unit that the server skips shows its cause in Hasil, and the list is read again after the commit", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path !== APPROVE_PATH) return base(path, options);
            const units = options!.json!.units;
            return ResponseRecommendationApproveSchema.parse({
                results: [
                    { unit: units[0]!.unit, label: "Prodev 1", result: "APPROVED", cause: null, draft_pos: [] },
                    { unit: units[1]!.unit, label: "Prodev 2", result: "SKIPPED", cause: "SIGN_OFF_STALE", draft_pos: [] },
                ],
                approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: 1, replayed: false,
            });
        });
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2");
        fireEvent.click(button("Setujui (2)"));
        const open = await approveDialog();
        const before = callsTo(UNITS_PATH).length;
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));

        const hasil = await screen.findByRole("dialog", { name: "Hasil" });
        expect(within(hasil).getByText("Prodev 2")).toBeTruthy();
        expect(within(hasil).getByText("Isi berubah setelah diajukan")).toBeTruthy();
        await waitFor(() => expect(callsTo(UNITS_PATH).length).toBeGreaterThan(before));
    });

    // S2-R3-F4: "Buka" from Forecast RM to another group or period of the same route.
    test("S2-R3-F4: 'Buka' of another RM group and period passes the route parameters and closes the Sheet", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
        server = [sheetRow(1, { unit: { kind: "RM_GROUP", key: "FP_LOCAL", month: 2, year: 2027 }, label: "FP_LOCAL Februari 2027" })];
        renderSheet();
        const sheet = await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("FP_LOCAL Februari 2027")).toBeTruthy());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

        const link = within(sheet).getByRole("link", { name: "Buka" });
        expect(link.getAttribute("href")).toBe("/forecast/rm");
        expect(JSON.parse(link.getAttribute("data-search")!)).toEqual({ group: "FP_LOCAL", start_month: 2, start_year: 2027 });
        fireEvent.click(link);

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Persetujuan Rekomendasi" })).toBeNull());
    });

    test("R3-R2-F5: 'Buka' closes the Sheet, so the panel of the other unit is not hidden behind it", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve", "prodev:read"]);
        server = [sheetRow(1)];
        renderSheet();
        const sheet = await loadedSheet();

        fireEvent.click(within(sheet).getByRole("link", { name: "Buka" }));

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Persetujuan Rekomendasi" })).toBeNull());
    });

    test("R2-R2-F8: a failed refresh after Setujui shows the saved-but-stale notice in Hasil, and the Sheet list shows its standard error state after Hasil closes", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path !== APPROVE_PATH) return base(path, options);
            const units = options!.json!.units;
            return ResponseRecommendationApproveSchema.parse({
                results: [
                    { unit: units[0]!.unit, label: "Prodev 1", result: "APPROVED", cause: null, draft_pos: [] },
                    { unit: units[1]!.unit, label: "Prodev 2", result: "SKIPPED", cause: "SIGN_OFF_STALE", draft_pos: [] },
                ],
                approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: 1, replayed: false,
            });
        });
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2");
        fireEvent.click(button("Setujui (2)"));
        const open = await approveDialog();
        failUnits = () => true;
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));

        expect(await within(open).findByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeTruthy();
        fireEvent.click(within(open).getAllByRole("button", { name: "Tutup" }).at(-1)!);

        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Hasil|Setujui/ })).toBeNull());
        // The recovery stays inside the dialog (DS-M07): the Sheet shows no page-level notice, only the error state of its own list.
        expect(await screen.findByText("Daftar unit tidak dapat dimuat")).toBeTruthy();
        expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull();
        failUnits = () => false;
        const before = unitsQueries().length;
        fireEvent.click(button("Coba Lagi"));
        await waitFor(() => expect(unitsQueries().length).toBeGreaterThan(before));
        await waitFor(() => expect(screen.queryByText("Daftar unit tidak dapat dimuat")).toBeNull());
    });

    // R3-R2-F6, FQ02, FQ04, T59: each deny cell of the Sheet is tried: no dialog and no request leave.
    test.each([
        ["PPIC", ["forecast:rm:read", "forecast:rm:submit"]],
        ["Reader", ["forecast:rm:read"]],
        ["Purchase", ["purchase:po:local:read"]],
        ["Admin Forecast", ["forecast:rm:unfinalize"]],
    ])("R3-R2-F6: %s has no Sheet button and sends nothing", (_role, keys) => {
        permission.keys = new Set(keys);
        renderSheet();

        expect(screen.queryByRole("button", { name: "Persetujuan Bulan" })).toBeNull();
        expect(callsTo(UNITS_PATH)).toHaveLength(0);
    });

    test("R3-R2-F6: under act-as, a tried approve, reject, confirm-empty, and approve-all open no dialog and send no request", async () => {
        server = [sheetRow(1), emptyRow(2)];
        renderSheet();
        await loadedSheet();
        select("Prodev 1", "Prodev 2");
        act(() => { store.set(actAsTokenAtom, "act-as-token"); });

        for (const name of [/^Setujui \(/, /^Tolak \(/, /^Konfirmasi Kosong \(/, /^Setujui Semua yang Siap \(/]) fireEvent.click(button(name));

        expect(screen.queryByRole("dialog", { name: /^(Setujui|Tolak|Konfirmasi)/ })).toBeNull();
        for (const path of [APPROVE_PATH, PREVIEW_PATH, CONFIRM_EMPTY_PATH, "/forecast/recommendation/reject"]) expect(callsTo(path)).toHaveLength(0);
    });
});

// ═══ CODE branch review r1, slice F1 (F1-R1-F2, F3, F4) ═════════════════════════════════════════════════════════════

describe("Sheet after the CODE branch review r1 (F1-R1-F2, F1-R1-F3, F1-R1-F4)", () => {
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    const counts = { all: 2, ready: 2, empty: 1, not_ready: 0, done: 0 };

    test("F1-R1-F2 (BR8, H01): a unit that the EMPTY read and the READY read both hold makes both lists read again, so no preview holds a unit twice", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let emptyReads = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            // The first EMPTY read saw unit 1 before PPIC filled its WO; the READY read saw it after the submit.
            if (path === UNITS_PATH && options?.searchParams?.filter === "EMPTY" && (emptyReads += 1) === 1) {
                return ResponseRecommendationUnitsSchema.parse({ units: [emptyRow(1)], next_cursor: null, counts });
            }
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(button("Setujui Semua yang Siap (2)"));
        const open = await approveDialog();

        expect(emptyReads).toBeGreaterThanOrEqual(2);
        expect(unitsQueries().filter((query) => query.filter === "READY").length).toBeGreaterThanOrEqual(2);
        expect(within(open).queryByRole("checkbox", { name: /Konfirmasi juga/ })).toBeNull();
        for (const call of callsTo(PREVIEW_PATH)) expect(new Set(keysOf(bodyOf(call))).size).toBe(bodyOf(call).units.length);
        expect(keysOf(lastBody(PREVIEW_PATH))).toEqual([guid(1), guid(2)]);
    }, 30_000);

    test("F1-R1-F2: a conflict that the re-read does not clear shows the read error with 'Coba Lagi' and leaves the empty units out of the batch", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === UNITS_PATH && options?.searchParams?.filter === "EMPTY") {
                return ResponseRecommendationUnitsSchema.parse({ units: [emptyRow(1)], next_cursor: null, counts });
            }
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(button("Setujui Semua yang Siap (2)"));

        expect(await screen.findByText("Daftar unit tidak dapat dimuat", {}, { timeout: 8000 })).toBeTruthy();
        // The pair stays inconsistent after one re-read: no batch holds unit 1 twice, and no empty unit joins it.
        expect(screen.queryByRole("checkbox", { name: /Konfirmasi juga/ })).toBeNull();
        expect(unitsQueries().filter((query) => query.filter === "EMPTY")).toHaveLength(2);
        // FE-R2-F3: no preview runs while the lists are inconsistent, so no Draft PO count shows beside the read error.
        expect(callsTo(PREVIEW_PATH)).toHaveLength(0);
        expect(screen.queryByText(/Draft PO dibuat otomatis/)).toBeNull();
    }, 30_000);

    test("F1-R1-F3 (DS-M07, FS12): 'Periksa Data' reads the month of the units in the lost request, not the month that the Sheet filter shows now", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH && (approves += 1) === 1) throw lostAnswer();
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        // The ticked unit of January stays selected when the filter moves to February only.
        select("Prodev 1");
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat daftar unit")).toBeNull());
        fireEvent.click(button("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });

        const before = unitsQueries().length;
        fireEvent.click(within(open).getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(unitsQueries().slice(before).map((query) => query.months)).toContain("1-2027"));
        // The first body and key stay for the resend.
        fireEvent.click(within(open).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(APPROVE_PATH)[1])).toEqual(bodyOf(callsTo(APPROVE_PATH)[0]));
    }, 30_000);

    test("F1-R1-F4: a unit that the user ticks while the refresh of an earlier approve runs stays selected when the refresh ends", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let gated = false;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === UNITS_PATH && gated) await gate;
            const answer = await base(path, options);
            if (path === APPROVE_PATH) gated = true;
            return answer;
        });
        renderSheet();
        await loadedSheet();
        select("Prodev 1");
        fireEvent.click(button("Setujui (1)"));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: APPROVE_TITLE })).toBeNull());
        // The refresh of the list still runs; the user picks unit 2 now.
        expect(screen.getByText("0 dipilih")).toBeTruthy();
        select("Prodev 2");
        expect(screen.getByText("1 dipilih")).toBeTruthy();

        release();
        await waitFor(() => expect(unitsQueries().length).toBeGreaterThan(1));
        // FE-R2-F5: `isFetching()` is a number; wait until no unit list is loading, then check that unit 2 stays selected.
        await waitFor(() => expect(client.isFetching({ queryKey: [...recommendationKeys.all, "units"] })).toBe(0));
        expect(screen.getByText("1 dipilih")).toBeTruthy();
        expect((rowCheckbox("Prodev 2") as HTMLInputElement).getAttribute("aria-checked")).toBe("true");
    }, 30_000);
});

// ═══ CODE branch review r2, slice FE (FE-R2-F2, FE-R2-F4) ═══════════════════════════════════════════════════════════

describe("Sheet after the CODE branch review r2 (FE-R2-F2, FE-R2-F4)", () => {
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    const counts = { all: 2, ready: 2, empty: 1, not_ready: 0, done: 0 };
    const FEBRUARY_UNIT = () => unitAt(2, 2);

    test("FE-R2-F2 (BR8): the re-read of an older month scope that ends after a newer one never replaces the verdict of the newer scope", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: FEBRUARY_UNIT() })];
        const base = api.apiFetch.getMockImplementation()!;
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let scopeAEmptyReads = 0;
        let gatedRead = false;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            const query = options?.searchParams;
            if (path === UNITS_PATH && query?.filter === "EMPTY") {
                // Every scope keeps one unit in both lists: the conflict never clears.
                const answer = ResponseRecommendationUnitsSchema.parse({
                    units: [query.months.includes("1-2027") ? emptyRow(1) : emptyRow(2, { unit: FEBRUARY_UNIT() })], next_cursor: null, counts,
                });
                // The re-read of scope A (January and February) waits; the first read of scope A does not.
                if (query.months === "1-2027,2-2027" && (scopeAEmptyReads += 1) === 2) {
                    gatedRead = true;
                    await gate;
                }
                return answer;
            }
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await screen.findByRole("dialog", { name: APPROVE_TITLE });
        await waitFor(() => expect(gatedRead).toBe(true));

        // The user moves to February while the re-read of scope A still runs. Scope B reads, re-reads, and settles on its conflict.
        fireEvent.click(within(open).getByRole("checkbox", { name: "Januari 2027" }));
        expect(await within(open).findByRole("button", { name: "Coba Lagi" }, { timeout: 8000 })).toBeTruthy();

        release();
        await act(async () => { await Promise.resolve(); });
        await waitFor(() => expect(client.isFetching()).toBe(0));
        // The late answer of scope A is ignored: the dialog still shows the read error of scope B with its retry.
        expect(within(open).getByRole("button", { name: "Coba Lagi" })).toBeTruthy();
        expect(within(open).queryByText("Memuat unit...")).toBeNull();
    }, 30_000);

    /** Opens the Sheet on January and February, ticks unit 1 (January), moves the filter to February, and lets the January reads expire. */
    const tickJanuaryThenShowFebruary = async (...more: string[]) => {
        server = [sheetRow(1), sheetRow(2, { unit: FEBRUARY_UNIT() }), sheetRow(3, { unit: unitAt(3, 2) })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        select("Prodev 1");
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat daftar unit")).toBeNull());
        // The reads that held January are past their cache time (the default is five minutes) and leave the cache.
        act(() => {
            client.removeQueries({
                predicate: (query) => {
                    const months = (query.queryKey[2] as { months?: Array<{ month: number }> } | undefined)?.months;
                    return months?.some((month) => month.month === 1) ?? false;
                },
            });
        });
        select(...more);
        fireEvent.click(button(`Setujui (${1 + more.length})`));
        return approveDialog();
    };

    test("FE-R2-F4 (DS-M07, FS12): 'Periksa Data' reads the month of the units in the lost request even when its cached read has expired", async () => {
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH && (approves += 1) === 1) throw lostAnswer();
            return base(path, options);
        });
        const open = await tickJanuaryThenShowFebruary();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (1)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });

        const before = unitsQueries().length;
        fireEvent.click(within(open).getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(unitsQueries().slice(before).map((query) => query.months)).toContain("1-2027"));
        await waitFor(() => expect(within(open).getByRole("button", { name: "Periksa Data" }).hasAttribute("disabled")).toBe(false));
        expect(within(open).queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull();
    }, 30_000);

    test("FE-R2-F4 (FS12): 'Coba Lagi' in Hasil reads the month whose read failed (January) while the Sheet shows February, and a fresh answer ends the notice of the dialog", async () => {
        // Hasil stays open (one unit is skipped), so the notice of the dialog is on screen.
        holdHasilOpen();
        const open = await tickJanuaryThenShowFebruary("Prodev 2");
        // From now on the January reads fail, so the refresh after the confirmed save is not fresh.
        failUnits = (query) => query.months.includes("1-2027");
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        const notice = await within(open).findByText("Tersimpan, tetapi data gagal dimuat ulang", {}, { timeout: 8000 });

        failUnits = () => false;
        const before = unitsQueries().length;
        fireEvent.click(within(notice.closest("[role]") as HTMLElement).getByRole("button", { name: "Coba Lagi" }));
        // The retry reads the query key of January, not only the month on screen.
        await waitFor(() => expect(unitsQueries().slice(before)).toContainEqual(expect.objectContaining({ months: "1-2027", filter: "ALL" })));
        await waitFor(() => expect(within(open).queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull());
    }, 30_000);
});

// ═══ CODE branch review r3, slice FE (R3-F2, R3-F3, R3-F4) ══════════════════════════════════════════════════════════

describe("Sheet after the CODE branch review r3 (R3-F2, R3-F3, R3-F4)", () => {
    const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
    const NOTICE = "Tersimpan, tetapi data gagal dimuat ulang";

    /** The Sheet shows February only; unit 1 (January) stays ticked from the time that January was shown. */
    const februaryOnScreen = async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) }), sheetRow(3, { unit: unitAt(3, 2) })];
        renderSheet();
        await loadedSheet();
        fireEvent.click(button(/^Bulan:/));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        select("Prodev 1");
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat daftar unit")).toBeNull());
    };

    test("R3-F2 (DS-M07, FS12): a month that the user left out of the payload in the dialog is not a refresh target, so its failed read shows no notice", async () => {
        await februaryOnScreen();
        // Hasil stays open (one unit is skipped), so a notice of the refresh would show in the dialog.
        holdHasilOpen();
        select("Prodev 2", "Prodev 3");
        fireEvent.click(button("Setujui (3)"));
        const open = await approveDialog();
        // The user clears January in the dialog: the payload holds the units 2 and 3 only.
        fireEvent.click(within(open).getByRole("checkbox", { name: "Januari 2027" }));
        fireEvent.click(within(open).getByRole("button", { name: "Perbarui Pratinjau" }));
        await within(open).findByText(/Draft PO dibuat otomatis/, {}, { timeout: 8000 });
        failUnits = (query) => query.months.includes("1-2027");
        const before = unitsQueries().length;

        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        expect(keysOf(lastBody(APPROVE_PATH))).toEqual([guid(2), guid(3)]);
        // The refresh read the month of the payload (the one on screen) and the dialog still shows its result.
        await waitFor(() => expect(unitsQueries().slice(before)).toContainEqual(expect.objectContaining({ months: "2-2027" })));
        await waitFor(() => expect(client.isFetching({ queryKey: [...recommendationKeys.all, "units"] })).toBe(0));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

        expect(screen.getByRole("dialog", { name: /Hasil|Setujui/ })).toBe(open);
        expect(within(open).queryByText(NOTICE)).toBeNull();
    }, 30_000);

    test("R3-F4 (BR8): while the ready list cannot be read, a held request runs no new preview when the window gets focus again", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH && (approves += 1) === 1) throw lostAnswer();
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        fireEvent.click(await screen.findByRole("button", { name: "Setujui Semua yang Siap (2)" }));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });
        failUnits = (query) => query.filter === "READY";
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.all }); });
        await within(await screen.findByRole("dialog", { name: APPROVE_TITLE })).findByText("Daftar unit tidak dapat dimuat");
        await waitFor(() => expect(client.isFetching()).toBe(0));

        const before = callsTo(PREVIEW_PATH).length;
        await act(async () => {
            focusManager.setFocused(false);
            focusManager.setFocused(true);
            await new Promise((resolve) => setTimeout(resolve, 100));
        });

        expect(callsTo(PREVIEW_PATH)).toHaveLength(before);
        // The stored request stays for the resend.
        expect(within(screen.getByRole("dialog", { name: APPROVE_TITLE })).getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    }, 30_000);
});

// ═══ CODE branch review r4, slice FE (R4-F1, R4-F2, R4-F3) ══════════════════════════════════════════════════════════

describe("Sheet after the CODE branch review r4 (R4-F1, R4-F2, R4-F3)", () => {
    const NOTICE = "Tersimpan, tetapi data gagal dimuat ulang";
    const settleReads = async () => {
        await waitFor(() => expect(client.isFetching({ queryKey: [...recommendationKeys.all, "units"] })).toBe(0));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    };
    /** The Sheet shows the months after the click order of `steps`: the label of one month is clicked in the open "Bulan" filter. */
    const toggleMonths = async (...labels: string[]) => {
        fireEvent.click(button(/^Bulan:/));
        for (const label of labels) fireEvent.click(await screen.findByRole("checkbox", { name: label }));
    };

    test("R4-F1 (DS-M07, FS12): a cached read of the month of the payload that also holds a month outside the payload is not a refresh target", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) }), sheetRow(3, { unit: unitAt(3, 3) }), sheetRow(4, { unit: unitAt(4, 2) })];
        renderSheet();
        await loadedSheet();
        // The read of January and February stays in the cache; then the Sheet moves to March, and the ticked February unit stays.
        await toggleMonths("Februari 2027");
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        select("Prodev 2", "Prodev 4");
        fireEvent.click(await screen.findByRole("checkbox", { name: "Maret 2027" }));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Januari 2027" }));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("3-2027"));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat daftar unit")).toBeNull());

        // Hasil stays open (one unit is skipped), so a notice of the refresh would show in the dialog.
        holdHasilOpen();
        fireEvent.click(button("Setujui (2)"));
        const open = await approveDialog();
        // From now on the read of January and February together fails. The payload holds February only.
        failUnits = (query) => query.months === "1-2027,2-2027";
        const before = unitsQueries().length;
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        expect(keysOf(lastBody(APPROVE_PATH))).toEqual([guid(2), guid(4)]);
        // The refresh read the screen (March) and the payload month (February), and the dialog still shows its result.
        await waitFor(() => expect(unitsQueries().slice(before).map((query) => query.months)).toEqual(expect.arrayContaining(["3-2027", "2-2027"])));
        await settleReads();

        expect(screen.getByRole("dialog", { name: /Hasil|Setujui/ })).toBe(open);
        expect(within(open).queryByText(NOTICE)).toBeNull();
    }, 30_000);

    test("R4-F3 (FS12): 'Periksa Data' of a held 'Setujui Semua yang Siap' request reads the month of its payload after the Sheet left that month", async () => {
        server = [sheetRow(1), sheetRow(2, { unit: unitAt(2, 2) })];
        const base = api.apiFetch.getMockImplementation()!;
        let approves = 0;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            if (path === APPROVE_PATH && (approves += 1) === 1) throw new ApiOutcomeUnknownError("network", new TypeError("offline"));
            return base(path, options);
        });
        renderSheet();
        await loadedSheet();
        // The Sheet shows the tab "Siap" of both months; no read of the tab "Semua" of January stays in the cache.
        await toggleMonths("Februari 2027");
        await waitFor(() => expect(rowCheckbox("Prodev 2")).toBeTruthy());
        openTab(/^Siap/);
        await waitFor(() => expect(unitsQueries().at(-1)).toMatchObject({ months: "1-2027,2-2027", filter: "READY" }));
        act(() => { client.removeQueries({ queryKey: recommendationKeys.units({ months: [READ_MONTH], filter: "ALL" }) }); });
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: /^Setujui Semua yang Siap/ }));
        const open = await approveDialog();
        fireEvent.click(within(open).getByRole("button", { name: "Setujui (2)" }));
        await within(open).findByRole("button", { name: "Kirim Ulang" });

        // The Sheet moves to February while the held request keeps both months.
        fireEvent.click(screen.getByRole("button", { name: /^Bulan:/, hidden: true }));
        const filterJanuary = (await screen.findAllByRole("checkbox", { name: "Januari 2027", hidden: true })).find((box) => !open.contains(box));
        fireEvent.click(filterJanuary!);
        await waitFor(() => expect(unitsQueries().at(-1)?.months).toBe("2-2027"));

        const before = unitsQueries().length;
        fireEvent.click(within(open).getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(unitsQueries().slice(before).map((query) => query.months)).toContain("1-2027"));
        await waitFor(() => expect(within(open).getByRole("button", { name: "Periksa Data" }).hasAttribute("disabled")).toBe(false));
        expect(within(open).queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull();
    }, 30_000);
});

// ═══ CODE branch review r6, slice FE (R6-F1) ════════════════════════════════════════════════════════════════════════

describe("Sheet after the CODE branch review r6 (R6-F1)", () => {
    const NOTICE = "Tersimpan, tetapi data gagal dimuat ulang";

    test("R6-F1 (DS-M07, FS12): the late failed refresh of save A shows no notice in dialog B, which is not sent yet", async () => {
        server = readyRows(2);
        const base = api.apiFetch.getMockImplementation()!;
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let gated = false;
        api.apiFetch.mockImplementation(async (path: string, options?: { json?: ApproveBody; searchParams?: UnitsQuery }) => {
            // From the save of A on, every list read waits and then fails.
            if (path === UNITS_PATH && gated) {
                await gate;
                throw new ApiClientError(500, "INTERNAL", { code: "INTERNAL" });
            }
            const answer = await base(path, options);
            if (path === APPROVE_PATH) gated = true;
            return answer;
        });
        renderSheet();
        await loadedSheet();
        // Save A: unit 1. Its dialog closes while its refresh waits.
        select("Prodev 1");
        fireEvent.click(button("Setujui (1)"));
        const first = await approveDialog();
        fireEvent.click(within(first).getByRole("button", { name: "Setujui (1)" }));
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: APPROVE_TITLE })).toBeNull());

        // Dialog B opens for unit 2 before the refresh of A ends.
        select("Prodev 2");
        fireEvent.click(button("Setujui (1)"));
        const second = await approveDialog();
        release();
        // The refresh of A fails now; wait until its reads have ended.
        await waitFor(() => expect(client.isFetching({ queryKey: [...recommendationKeys.all, "units"] })).toBe(0));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

        expect(within(second).queryByText(NOTICE)).toBeNull();
        expect(callsTo(APPROVE_PATH)).toHaveLength(1);
    }, 30_000);
});
