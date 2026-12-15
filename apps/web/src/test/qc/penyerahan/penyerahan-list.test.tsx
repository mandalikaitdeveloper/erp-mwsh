/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: unknown }) => (
        <a data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
}));
const usePenyerahanList = vi.hoisted(() => vi.fn());
vi.mock("@/features/qc/penyerahan/use.penyerahan", () => ({ usePenyerahanList }));

import { ResponseQCPenyerahanListSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PenyerahanListPage } from "@/features/qc/penyerahan/components/penyerahan-list";
import { wirePenyerahanPage, wirePenyerahanRow } from "./penyerahan.fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const search = { page: 1, take: 50, sortBy: "created_at", sortOrder: "desc" } as never;
const page = (items: Record<string, unknown>[]) =>
    ResponseQCPenyerahanListSchema.parse({ ...wirePenyerahanPage({}), items, total: items.length });
const show = (items: Record<string, unknown>[], onPatch = vi.fn(), current: Record<string, unknown> = {}) => {
    usePenyerahanList.mockReturnValue({ data: page(items), isLoading: false, isError: false, refetch: vi.fn() });
    render(<PenyerahanListPage search={{ ...(search as object), ...current } as never} onPatch={onPatch} />);
    return onPatch;
};
const draft = {
    ...wirePenyerahanRow,
    slug: "pyr-draft",
    penyerahan_number: null,
    status: "DRAFT",
    destination_warehouse: null,
    line_count: 2,
    submitted_at: null,
};

describe("Penyerahan list columns (AC67)", () => {
    it("shows the number, status, incoming, PO, destination, line count and date of a posted row", () => {
        show([wirePenyerahanRow]);
        const row = screen.getByText("QCP-202612-0001").closest("tr");
        if (!row) throw new Error("Expected the posted row");
        const cells = within(row);
        expect(cells.getByText("Diajukan")).toBeTruthy();
        expect(cells.getByText("QCI-202612-0001")).toBeTruthy();
        expect(cells.getByText("PO-202612-0001")).toBeTruthy();
        expect(cells.getByText("Gudang RM")).toBeTruthy();
        expect(cells.getByText("RM")).toBeTruthy();
        expect(cells.getByText("1")).toBeTruthy();
        expect(cells.getByText(/15 Des 2026/)).toBeTruthy();
    });

    it("links the number to the detail by slug", () => {
        show([wirePenyerahanRow]);
        const link = screen.getByText("QCP-202612-0001").closest("a");
        expect(link?.getAttribute("data-to")).toBe("/qc/penyerahan/$slug");
        expect(link?.getAttribute("data-params")).toBe(JSON.stringify({ slug: "pyr-a" }));
    });

    it("shows Draf for a DRAFT without a number and the missing-holder text without a Warehouse", () => {
        show([draft]);
        expect(screen.getByText("Draf")).toBeTruthy();
        expect(screen.getByText("Belum diajukan")).toBeTruthy();
        expect(screen.getByText("Gudang utama belum diatur")).toBeTruthy();
    });

    it("shows a dash in the PO column when the PO has no number", () => {
        show([{ ...wirePenyerahanRow, po: { slug: "po-a", po_number: null } }]);
        const row = screen.getByText("QCP-202612-0001").closest("tr");
        if (!row) throw new Error("Expected the row");
        expect(within(row).getByText("-")).toBeTruthy();
    });

    it("shows the current main holder of a DRAFT when there is one", () => {
        show([{ ...draft, destination_warehouse: { slug: "gudang-rm", name: "Gudang Utama RM" } }]);
        expect(screen.getByText("Gudang Utama RM")).toBeTruthy();
    });

    it("shows the date of the creation for a DRAFT", () => {
        show([draft]);
        expect(screen.getByText(/15 Des 2026/)).toBeTruthy();
    });
});

describe("Penyerahan list states", () => {
    it("shows the empty state text of ui.md", () => {
        show([]);
        expect(screen.getByText(/Belum ada Penyerahan\./)).toBeTruthy();
        expect(screen.getByText(/Draf dibuat otomatis setelah keputusan QC GOOD\./)).toBeTruthy();
    });

    it("offers no create action (BR40)", () => {
        show([wirePenyerahanRow]);
        expect(screen.queryByRole("button", { name: /Tambah|Buat|Baru/ })).toBeNull();
    });

    it("shows an error with a retry when the list fails", () => {
        usePenyerahanList.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: vi.fn() });
        render(<PenyerahanListPage search={search} onPatch={vi.fn()} />);
        expect(screen.getByText(/Gagal memuat/)).toBeTruthy();
    });

    it("asks the hook for the URL search without a take", () => {
        show([wirePenyerahanRow], vi.fn(), { status: "POSTED", search: "QCP" });
        expect(usePenyerahanList).toHaveBeenCalledWith(expect.objectContaining({ status: "POSTED", search: "QCP", page: 1 }));
        expect(usePenyerahanList.mock.calls[0]?.[0]).not.toHaveProperty("take");
    });
});

describe("Penyerahan list filters stay in the URL (AC67)", () => {
    it("shows the URL search text in the search box", () => {
        show([wirePenyerahanRow], vi.fn(), { search: "QCP-1" });
        expect((screen.getByLabelText("Cari nomor, incoming, PO") as HTMLInputElement).value).toBe("QCP-1");
    });

    it("shows the status and the type filters with their URL values", () => {
        show([wirePenyerahanRow], vi.fn(), { status: "DRAFT", destination_kind: "FG" });
        expect(screen.getByLabelText("Filter status").textContent).toContain("Belum diajukan");
        expect(screen.getByLabelText("Filter tipe tujuan").textContent).toContain("FG");
    });

    it("resets the filters and the page through onPatch", () => {
        const onPatch = show([wirePenyerahanRow], vi.fn(), { status: "DRAFT", page: 3 });
        fireEvent.click(screen.getByRole("button", { name: /Reset filter/ }));
        expect(onPatch).toHaveBeenCalledWith({ search: undefined, status: undefined, destination_kind: undefined, page: 1 });
    });
});
