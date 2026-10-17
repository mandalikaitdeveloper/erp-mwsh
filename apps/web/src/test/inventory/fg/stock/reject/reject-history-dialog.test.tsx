/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FGRejectHistoryDialog } from "@/features/inventory/fg/stock/reject/components/reject-history-dialog";
import * as rejectHooks from "@/features/inventory/fg/stock/reject/use.reject";
import type { ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";

vi.mock("@/features/inventory/fg/stock/reject/use.reject", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/fg/stock/reject/use.reject")>();
    return {
        ...actual,
        useRejectFGQuery: vi.fn(),
    };
});

const mockItem: ResponseRejectFGDTO = {
    slug: "rej-test-1",
    document_number: "REJ-2026-0001",
    version: 1,
    status: "POSTED",
    operation: "RECLASSIFY",
    fg: { slug: "fg-1", code: "FG01", name: "Parfum Melati" },
    location: { type: "WAREHOUSE", slug: "wh-1", name: "Gudang Pusat" },
    occurred_on: "2026-10-16",
    qty: 5,
    reason: "Botol retak",
    notes: null,
    balances: {
        good: { before: 10, after: 5 },
        reject: { before: 0, after: 5 },
    },
    posting_group_id: "11111111-1111-4111-8111-111111111111",
    created_by: "tester@example.com",
    created_at: new Date("2026-10-16T10:00:00.000Z"),
    reversal_of: null,
    reversed_by: null,
    attachments: [],
};

const defaultQuery = {
    page: 1,
    take: 10,
    sortBy: "created_at" as const,
    sortOrder: "desc" as const,
};

describe("FGRejectHistoryDialog", () => {
    it("renders table with reject records and triggers onSelectReject on row click", () => {
        const onSelectReject = vi.fn();
        const onOpenChange = vi.fn();

        vi.mocked(rejectHooks.useRejectFGQuery).mockReturnValue({
            data: [mockItem],
            meta: { items: [mockItem], total: 1, page: 1, take: 10, query: defaultQuery },
            rejects: { items: [mockItem], total: 1, page: 1, take: 10, query: defaultQuery },
            reject: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectHistoryDialog
                open={true}
                onOpenChange={onOpenChange}
                onSelectReject={onSelectReject}
            />,
        );

        expect(screen.getByText("Riwayat Dokumen Reject FG")).toBeTruthy();
        expect(screen.getByText("REJ-2026-0001")).toBeTruthy();
        expect(screen.getByText("Parfum Melati")).toBeTruthy();
        expect(screen.getByText("5")).toBeTruthy();

        // Click on the detail button
        const detailButton = screen.getByRole("button", { name: /detail/i });
        fireEvent.click(detailButton);
        expect(onSelectReject).toHaveBeenCalledWith("rej-test-1");

        // Click on Tutup button
        const closeButton = screen.getByRole("button", { name: "Tutup" });
        fireEvent.click(closeButton);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("renders empty state when no reject documents exist", () => {
        vi.mocked(rejectHooks.useRejectFGQuery).mockReturnValue({
            data: [],
            meta: { items: [], total: 0, page: 1, take: 10, query: defaultQuery },
            rejects: { items: [], total: 0, page: 1, take: 10, query: defaultQuery },
            reject: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectHistoryDialog
                open={true}
                onOpenChange={vi.fn()}
                onSelectReject={vi.fn()}
            />,
        );

        expect(screen.getByText("Tidak ada dokumen reject yang ditemukan.")).toBeTruthy();
    });

    it("names only the fields that the API search matches in the search placeholder", () => {
        vi.mocked(rejectHooks.useRejectFGQuery).mockReturnValue({
            data: [],
            meta: { items: [], total: 0, page: 1, take: 10, query: defaultQuery },
            rejects: { items: [], total: 0, page: 1, take: 10, query: defaultQuery },
            reject: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectHistoryDialog
                open={true}
                onOpenChange={vi.fn()}
                onSelectReject={vi.fn()}
            />,
        );

        // The API searches the document number prefix and the FG code or name (reject.service.ts list).
        const input = screen.getByRole("textbox");
        expect(input.getAttribute("placeholder")).toBe("Cari nomor dokumen / kode / nama produk...");
        expect(input.getAttribute("placeholder")).not.toMatch(/alasan/i);
    });
});
