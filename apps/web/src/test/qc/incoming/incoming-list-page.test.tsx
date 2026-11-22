/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const useIncomingList = vi.hoisted(() => vi.fn());
vi.mock("@/features/qc/incoming/use.incoming", () => ({ useIncomingList }));
vi.mock("@/features/qc/incoming/components/incoming-list-table", () => ({ IncomingListTable: () => null }));
vi.mock("@/features/qc/incoming/components/incoming-detail", () => ({ IncomingDetailPage: () => null }));
vi.mock("@/features/qc/incoming/components/po-qc-coverage", () => ({ PurchaseOrderQCCoverage: () => null }));

import { IncomingListPage } from "@/features/qc/incoming/components";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const search = { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } as const;

// BR1: a QC incoming starts from a Tracking shipment ("Tandai Tiba"), not from the PO detail (CF1-F3).
describe("IncomingListPage guidance", () => {
    it("points the subtitle to the Tracking shipment", () => {
        useIncomingList.mockReturnValue({ data: { items: [], total: 0 }, isLoading: false, isError: false, refetch: vi.fn() });
        render(<IncomingListPage search={search} onPatch={vi.fn()} />);

        expect(screen.getByText(/Kedatangan dicatat dari pengiriman di Pelacakan PO/)).toBeTruthy();
        expect(screen.queryByText(/detail PO/)).toBeNull();
    });

    it("points the empty state to the Tracking shipment", () => {
        useIncomingList.mockReturnValue({ data: { items: [], total: 0 }, isLoading: false, isError: false, refetch: vi.fn() });
        render(<IncomingListPage search={search} onPatch={vi.fn()} />);

        expect(screen.getByText("Belum ada Incoming")).toBeTruthy();
        expect(screen.getByText(/tandai pengiriman tiba di Pelacakan PO/)).toBeTruthy();
        expect(screen.queryByText(/PO Open/)).toBeNull();
    });
});
