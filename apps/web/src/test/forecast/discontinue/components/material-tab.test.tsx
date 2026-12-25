/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";
import { DISCONTINUE_UNIT, newFlowUnit, withMaker } from "@/test/forecast/recommendation/unit-panel.fixtures";
import { ALKOHOL_ITEM_ID, BOTOL_ITEM_ID, makeTable, materialRow, PERIOD, withUser } from "./discontinue.fixtures";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const mocks = vi.hoisted(() => ({
    useDiscontinueMaterials: vi.fn(),
    exportCsv: vi.fn(),
    printPdf: vi.fn(),
    stage: "DRAFT" as "DRAFT" | "DIAJUKAN" | "DIRILIS",
    save: null as Record<string, unknown> | null,
    /** The unit of the new flow in the stage Menunggu Approval with a maker (T59: the dialogs and the Sheet button of the tab). */
    waitingApproval: false,
}));
// The stage comes from the unit read of the Recommendation module, the same query as the unit panel. This tab test checks
// the legacy panel, so the unit is a LEGACY unit with the faked stage (BR20).
vi.mock("@/features/forecast/recommendation/use.recommendation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/use.recommendation")>()),
    useRecommendationUnit: () => ({
        data: mocks.waitingApproval
            ? newFlowUnit({ stage: "WAITING_APPROVAL", unit: DISCONTINUE_UNIT, label: "Discontinue Januari 2027", ...withMaker("Rina PPIC") })
            : { flow: "LEGACY", legacy_finished: false, blockers: [], stage: mocks.stage },
        isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
    }),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", () => ({
    useDiscontinueMaterials: mocks.useDiscontinueMaterials,
    useActionDiscontinueMaterialReport: () => ({ exportCsv: mocks.exportCsv, isPending: false }),
    useActionDiscontinueMaterialPrint: () => ({ printPdf: mocks.printPdf, isPending: false }),
    // The save dialog mounts only after a click; its own test covers it. The slot-latch test swaps the outcome.
    useActionDiscontinueWorkOrderSave: () => mocks.save ?? { mutate: vi.fn(), isPending: false, data: undefined },
}));
// The panel has its own test (material-sign-off.test.tsx); here it shows the period that the tab passes.
vi.mock("@/features/forecast/discontinue/components/material-sign-off", () => ({
    MaterialSignOff: ({ period }: { period: { month: number; year: number } }) => <div data-testid="sign-off">{`${period.month}/${period.year}`}</div>,
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "u1" } }) }));
// The new-flow unit panel shows the link "Total Pembelian"; the router is replaced by a plain link (T59).
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children }: { children: React.ReactNode }) => <a href="/purchase/po">{children}</a>,
}));
// The note dialogs have their own tests (src/test/forecast/rm/note/components); here they show what the cell passes them.
vi.mock("@/features/forecast/rm/note/components/rm-note-dialog", () => ({
    RmNoteDialog: ({ itemId, sku, period, note }: { itemId: string; sku: string; period: { month: number; year: number }; note: { version: number } | null }) =>
        <div data-testid="note-dialog">{`${itemId}|${sku}|${period.month}/${period.year}|v${note?.version ?? 0}`}</div>,
}));
vi.mock("@/features/forecast/rm/note/components/rm-note-history-dialog", () => ({
    RmNoteHistoryDialog: ({ itemId, period }: { itemId: string; period: { month: number; year: number } }) =>
        <div data-testid="history-dialog">{`${itemId}|${period.month}/${period.year}`}</div>,
}));

import { MaterialTab } from "@/features/forecast/discontinue/components/material-tab";
import type { WorkOrderSaveSlot } from "@/features/forecast/discontinue/use.discontinue-material";

const MATERIAL_QUERY = { ...PERIOD, page: 1, take: 20, order: "asc" as const };

const result = (items: ReturnType<typeof materialRow>[], state: { isError?: boolean; error?: Error } = {}) => ({
    data: { items, total: items.length, page: 1, take: 20, query: MATERIAL_QUERY },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...state,
});

const EMPTY_SLOT = { attempt: null } as unknown as WorkOrderSaveSlot;

function renderTab(permissions: Parameters<typeof withUser>[0], saveSlot: WorkOrderSaveSlot = EMPTY_SLOT) {
    return render(withUser(permissions, <MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY })} saveSlot={saveSlot} />));
}

const READ = [PERMISSIONS.forecastRm.read];
const WRITE = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.workOrderWrite];

afterEach(() => {
    vi.resetAllMocks();
    mocks.stage = "DRAFT";
    mocks.save = null;
    mocks.waitingApproval = false;
});

describe("MaterialTab", () => {
    it("hides the Work Order save button from a user without forecast:rm:workorder-write", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(READ);

        expect(screen.queryByRole("button", { name: "Simpan Work Order" })).toBeNull();
        expect(screen.getByRole("button", { name: "CSV" })).toBeTruthy();
    });

    it("shows the Work Order save button to a user with forecast:rm:workorder-write and opens the confirm dialog", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(WRITE);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Work Order" }));

        expect(await screen.findByText("Simpan Work Order Discontinue?")).toBeTruthy();
    });

    it("FS12: a tab that mounts over a held save attempt shows the save dialog again", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(WRITE, { attempt: { key: "k1" } } as unknown as WorkOrderSaveSlot);

        expect(await screen.findByText("Simpan Work Order Discontinue?")).toBeTruthy();
    });

    it("FS12: a slot that gets an attempt after the tab mounted opens the save dialog", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));
        const table = makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY });

        const view = render(withUser(WRITE, <MaterialTab table={table} saveSlot={EMPTY_SLOT} />));
        expect(screen.queryByText("Simpan Work Order Discontinue?")).toBeNull();
        view.rerender(withUser(WRITE, <MaterialTab table={table} saveSlot={{ attempt: { key: "k1" } } as unknown as WorkOrderSaveSlot} />));

        expect(await screen.findByText("Simpan Work Order Discontinue?")).toBeTruthy();
    });

    it("FS12: a held attempt opens the dialog, Kirim Ulang commits and clears the slot, and the result stays until Tutup", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));
        const resend = vi.fn().mockResolvedValue({ sent: true, response: { created: 1, updated: 0, deleted: 0, skipped: [], replayed: false } });
        mocks.save = {
            status: "uncertain", error: null, reloadError: null, isSaving: false, attempt: { key: "k1", payload: PERIOD },
            postReplayRejection: null, firstSendFailure: null, resending: false, canResend: true,
            submit: vi.fn(), resend, checkData: vi.fn(), acknowledge: vi.fn(), discard: vi.fn(),
        };
        const table = makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY });
        const view = render(withUser(WRITE, <MaterialTab table={table} saveSlot={{ attempt: { key: "k1" } } as unknown as WorkOrderSaveSlot} />));

        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(resend).toHaveBeenCalledTimes(1));
        // The commit clears the slot: the page passes an empty slot and the hook reports no attempt.
        mocks.save = { ...mocks.save, status: "idle", attempt: null, canResend: false };
        view.rerender(withUser(WRITE, <MaterialTab table={table} saveSlot={EMPTY_SLOT} />));

        expect(await screen.findByText("1 dibuat, 0 diperbarui, 0 dihapus, 0 dilewati.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByText("Work Order Discontinue Tersimpan")).toBeNull());
    });

    it.each(["DIAJUKAN", "DIRILIS"] as const)("disables the Work Order save in a %s unit and shows the hint (AC40)", (stage) => {
        mocks.stage = stage;
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(WRITE);

        expect((screen.getByRole("button", { name: "Simpan Work Order" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeTruthy();
    });

    it("keeps the Work Order save enabled in a DRAFT unit without a hint", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(WRITE);

        expect((screen.getByRole("button", { name: "Simpan Work Order" }) as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeNull();
    });

    // T59 sweep, ui.md → Unit panel and Header button "Persetujuan Bulan" (AC7, AC17, permission matrix).
    describe("the new-flow unit of the tab: dialogs and Persetujuan Bulan", () => {
        const APPROVE = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.approve];
        const renderNewFlow = renderTab;

        it("a Manager SC opens the Tolak dialog of the unit panel and sees the header button Persetujuan Bulan", async () => {
            mocks.waitingApproval = true;
            mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

            renderNewFlow(APPROVE);
            const panel = await screen.findByRole("region", { name: "Rekomendasi unit" });
            fireEvent.click(within(panel).getByRole("button", { name: "Tolak" }));

            expect(await screen.findByRole("dialog", { name: "Tolak Rekomendasi Discontinue Januari 2027?" })).toBeTruthy();
            expect(screen.getByText("Persetujuan Bulan")).toBeTruthy();
        });

        it("a reader without forecast:rm:approve sees no Persetujuan Bulan button (permission matrix: deny)", async () => {
            mocks.waitingApproval = true;
            mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

            renderNewFlow(READ);
            await screen.findByRole("region", { name: "Rekomendasi unit" });

            expect(screen.queryByRole("button", { name: "Persetujuan Bulan" })).toBeNull();
        });

        it("Persetujuan Bulan opens the Sheet for the month of the tab", async () => {
            mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

            renderNewFlow(APPROVE);
            fireEvent.click(screen.getByRole("button", { name: "Persetujuan Bulan" }));

            const sheet = await screen.findByRole("dialog", { name: "Persetujuan Rekomendasi" });
            expect(within(sheet).getByRole("button", { name: /^Bulan: November 2026$/ })).toBeTruthy();
        });
    });

    it("hides the CSV buttons from a user without forecast:rm:read", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab([PERMISSIONS.forecastRm.workOrderWrite]);

        expect(screen.queryByRole("button", { name: "CSV" })).toBeNull();
    });

    it("exports the whole filtered list with every report column before the table reports its columns", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(READ);
        fireEvent.click(screen.getByRole("button", { name: "CSV" }));

        expect(mocks.exportCsv).toHaveBeenCalledTimes(1);
        expect(mocks.exportCsv.mock.calls[0]?.[0]).toMatchObject({ scope: "ALL", query: MATERIAL_QUERY, selectedIds: [] });
    });

    it("AC34: prints the shown page with Cetak / PDF, for a user with forecast:rm:read", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(READ);
        fireEvent.click(screen.getByRole("button", { name: "Cetak / PDF" }));

        expect(mocks.printPdf.mock.calls).toEqual([[MATERIAL_QUERY]]);
    });

    it("hides Cetak / PDF from a user without forecast:rm:read", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab([PERMISSIONS.forecastRm.workOrderWrite]);

        expect(screen.queryByRole("button", { name: "Cetak / PDF" })).toBeNull();
    });

    it("shows the signature panel of the period after the table, also for an empty list", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([]));

        renderTab(READ);

        expect(screen.getByTestId("sign-off").textContent).toBe(`${PERIOD.month}/${PERIOD.year}`);
    });

    it("shows the Work Order status and quantity of a row", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ work_order: { id: 7, status: "DRAFT", quantity: 5, version: 2 } })]));

        renderTab(READ);

        expect(screen.getByText("Draft")).toBeTruthy();
    });

    it("expands the FG breakdown of a row", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(READ);
        expect(screen.queryByText("FG-1 · Aurora")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Lihat rincian FG Alkohol" }));

        expect(screen.getByText("FG-1 · Aurora")).toBeTruthy();
    });

    it("shows the empty state that points to the FG tab", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([]));

        renderTab(READ);

        expect(screen.getByText("Belum ada kebutuhan material. Atur anchor di tab FG Discontinue lebih dulu.")).toBeTruthy();
    });

    it("shows the server error with a reload button", () => {
        mocks.useDiscontinueMaterials.mockReturnValue({ ...result([]), isError: true, error: new Error("Gagal") });

        renderTab(READ);

        expect(screen.getByRole("alert").textContent).toContain("Gagal");
        expect(screen.getByRole("button", { name: "Muat ulang" })).toBeTruthy();
    });

    it("AC16: shows the headers SKU and NAMA with the [FG or RM] badge and no Di QC column", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([
            materialRow({ stock: 50, open_po: 42, total_need: 200, recommendation: 50 }),
            materialRow({ item_id: BOTOL_ITEM_ID, sku: "FG-9", name: "Parfum Jadi", item_type: "FG" }),
        ]));

        renderTab(READ);

        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim().toLowerCase());
        // The first column is the row-selection checkbox.
        expect(headers.slice(1, 3)).toEqual(["sku", "nama"]);
        expect(headers).not.toContain("di qc");
        expect(headers).not.toContain("kode rm");
        const cells = screen.getByText("Alkohol").closest("tr")?.querySelectorAll("td") ?? [];
        const valueOf = (label: string) => cells[headers.indexOf(label)]?.textContent?.trim();
        expect(valueOf("sku")).toBe("RM-1");
        expect(valueOf("nama")).toBe("AlkoholRM");
        expect(valueOf("stok")).toBe("50");
        expect(valueOf("open po")).toBe("42");
        expect(valueOf("rekomendasi")).toBe("50");
        expect(screen.getByText("Parfum Jadi").closest("td")?.textContent).toBe("Parfum JadiFG");
    });

    it("sorts by the sku, name, total_need, and recommendation keys", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));
        const onSort = vi.fn();
        render(withUser(READ, <MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY, onSort })} saveSlot={EMPTY_SLOT} />));

        for (const label of ["SKU", "NAMA", "TOTAL KEBUTUHAN", "REKOMENDASI"]) {
            fireEvent.click(screen.getByRole("button", { name: label }));
        }

        expect(onSort.mock.calls).toEqual([["sku"], ["name"], ["total_need"], ["recommendation"]]);
    });

    it("sends the item UUIDs of the selected rows to the CSV (selected_ids)", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(READ);
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "CSV Terpilih" }));

        expect(mocks.exportCsv).toHaveBeenCalledTimes(1);
        expect(mocks.exportCsv.mock.calls[0]?.[0]).toMatchObject({ scope: "SELECTED", selectedIds: [ALKOHOL_ITEM_ID] });
    });
});

// Permission matrix of ui.md: one case per line. The route guard and the other tabs are covered elsewhere.
describe("MaterialTab permission matrix", () => {
    const FINALIZE = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.finalize];

    it("read only: no Work Order save and no note edit control, with the CSV, print, and note history", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note: { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date("2026-11-01T00:00:00Z") } })]));

        renderTab(READ);

        expect(screen.queryByRole("button", { name: "Simpan Work Order" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ubah catatan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "CSV" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Cetak / PDF" })).toBeTruthy();
    });

    it("forecast:rm:adjust: the note cell shows the edit control beside the history control", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note: { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date("2026-11-01T00:00:00Z") } })]));

        renderTab([PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust]);

        expect(screen.getByRole("button", { name: "Ubah catatan" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan Work Order" })).toBeNull();
    });

    it("forecast:rm:workorder-write: shows Simpan Work Order and no note edit control", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(WRITE);

        expect(screen.getByRole("button", { name: "Simpan Work Order" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
    });

    it("forecast:rm:finalize: shows no Work Order save and no note edit control (the sign action is the panel's)", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow()]));

        renderTab(FINALIZE);

        expect(screen.queryByRole("button", { name: "Simpan Work Order" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
    });
});

describe("MaterialTab note cell (AC14, BR12)", () => {
    it("AC14: shows the stored note with its edit and history controls for forecast:rm:adjust", () => {
        const note = { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date("2026-11-01T00:00:00Z") };
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note })]));

        renderTab([PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust]);

        expect(screen.getByText("Cek MOQ")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Ubah catatan" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
    });

    it("AC14: opens the item note edit dialog and the history dialog from the row", async () => {
        const note = { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date("2026-11-01T00:00:00Z") };
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note })]));

        renderTab([PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust]);
        fireEvent.click(screen.getByRole("button", { name: "Ubah catatan" }));

        expect(await screen.findByTestId("note-dialog")).toBeTruthy();
        expect(screen.getByTestId("note-dialog").textContent).toBe(`${ALKOHOL_ITEM_ID}|RM-1|${PERIOD.month}/${PERIOD.year}|v2`);

        fireEvent.click(screen.getByRole("button", { name: "Riwayat catatan" }));
        expect((await screen.findByTestId("history-dialog")).textContent).toBe(`${ALKOHOL_ITEM_ID}|${PERIOD.month}/${PERIOD.year}`);
    });

    it("AC14: shows a dash and an add control when the row has no note", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note: null })]));

        renderTab([PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust]);

        const column = screen.getAllByRole("columnheader").findIndex((header) => header.textContent?.includes("CATATAN"));
        expect(column).toBeGreaterThanOrEqual(0);
        expect(within(screen.getAllByRole("row")[1]!).getAllByRole("cell")[column]!.textContent).toContain("—");
        expect(screen.getByRole("button", { name: "Tambah catatan" })).toBeTruthy();
    });
});
