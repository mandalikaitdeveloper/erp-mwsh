/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";
import { makeTable, materialRow, PERIOD, withUser } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({
    useDiscontinueMaterials: vi.fn(),
    exportCsv: vi.fn(),
    printPdf: vi.fn(),
    stage: "DRAFT" as "DRAFT" | "DIAJUKAN" | "DIRILIS",
}));
// The stage comes from the same query as the signature panel.
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({
    useDiscontinueSignOff: () => ({ data: { stage: mocks.stage } }),
}));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", () => ({
    useDiscontinueMaterials: mocks.useDiscontinueMaterials,
    useActionDiscontinueMaterialReport: () => ({ exportCsv: mocks.exportCsv, isPending: false }),
    useActionDiscontinueMaterialPrint: () => ({ printPdf: mocks.printPdf, isPending: false }),
    // The save dialog mounts only after a click; its own test covers it.
    useActionDiscontinueWorkOrderSave: () => ({ mutate: vi.fn(), isPending: false, data: undefined }),
}));
// The panel has its own test (material-sign-off.test.tsx); here it shows the period that the tab passes.
vi.mock("@/features/forecast/discontinue/components/material-sign-off", () => ({
    MaterialSignOff: ({ period }: { period: { month: number; year: number } }) => <div data-testid="sign-off">{`${period.month}/${period.year}`}</div>,
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "u1" } }) }));
// The note dialog has its own test; here it shows the period that the tab passes (plan N8).
vi.mock("@/features/forecast/rm/note/components/rm-note-dialog", () => ({
    RmNoteDialog: ({ period, rmSlug }: { period: { month: number; year: number }; rmSlug: string }) =>
        <div data-testid="note-dialog">{`${rmSlug} ${period.month}/${period.year}`}</div>,
}));

import { MaterialTab } from "@/features/forecast/discontinue/components/material-tab";

const MATERIAL_QUERY = { ...PERIOD, page: 1, take: 20, order: "asc" as const };

const result = (items: ReturnType<typeof materialRow>[], state: { isError?: boolean; error?: Error } = {}) => ({
    data: { items, total: items.length, page: 1, take: 20, query: MATERIAL_QUERY },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...state,
});

function renderTab(permissions: Parameters<typeof withUser>[0]) {
    return render(withUser(permissions, <MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY })} />));
}

const READ = [PERMISSIONS.forecastRm.read];
const WRITE = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.workOrderWrite];

afterEach(() => {
    vi.resetAllMocks();
    mocks.stage = "DRAFT";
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
        expect(mocks.exportCsv.mock.calls[0]?.[0]).toMatchObject({ scope: "ALL", query: MATERIAL_QUERY, selectedSlugs: [] });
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

    it("rm-notes AC10: shows the Catatan of the view's month and opens the editor for that period", () => {
        const note = { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date() };
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note })]));

        renderTab([...READ, PERMISSIONS.forecastRm.adjust]);
        fireEvent.click(screen.getByRole("button", { name: "Ubah catatan" }));

        expect(screen.getByText("CATATAN")).toBeTruthy();
        expect(screen.getByText("Cek MOQ")).toBeTruthy();
        expect(screen.getByTestId("note-dialog").textContent).toBe(`${materialRow().rm_slug} ${PERIOD.month}/${PERIOD.year}`);
    });

    it("rm-notes AC5: without forecast:rm:adjust the Catatan column offers history only", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ note: null })]));

        renderTab(READ);

        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
        expect(screen.getByRole("button", { name: "Riwayat catatan" })).toBeTruthy();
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

    it("AC20: shows Di QC 58 under its column, stock 50, open PO 42, and the recommendation 50", () => {
        mocks.useDiscontinueMaterials.mockReturnValue(result([materialRow({ stock: 50, in_qc: 58, open_po: 42, total_need: 200, recommendation: 50 })]));

        renderTab(READ);

        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim().toLowerCase());
        const cells = screen.getByText("Alkohol").closest("tr")?.querySelectorAll("td") ?? [];
        const valueOf = (label: string) => cells[headers.indexOf(label)]?.textContent?.trim();
        expect(valueOf("di qc")).toBe("58");
        expect(valueOf("stok")).toBe("50");
        expect(valueOf("open po")).toBe("42");
        expect(valueOf("rekomendasi")).toBe("50");
    });
});
