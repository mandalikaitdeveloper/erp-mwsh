/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { FGRejectDetailDialog } from "@/features/inventory/fg/stock/reject/components/reject-detail";
import * as rejectHooks from "@/features/inventory/fg/stock/reject/use.reject";
import type { ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";

vi.mock("@/features/inventory/fg/stock/reject/use.reject", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/fg/stock/reject/use.reject")>();
    return {
        ...actual,
        useRejectFG: vi.fn(),
        useActionRejectFG: vi.fn(() => ({
            reverse: { mutateAsync: vi.fn(), isPending: false },
            uploadAttachment: { mutateAsync: vi.fn(), isPending: false },
            deleteAttachment: { mutateAsync: vi.fn(), isPending: false },
        })),
    };
});

vi.mock("@/components/auth/can", () => ({
    Can: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const baseMockReject: ResponseRejectFGDTO = {
    slug: "rej-reversal-1",
    document_number: "REJ-2026-0099",
    version: 1,
    status: "POSTED",
    operation: "REVERSAL",
    fg: { slug: "fg-1", code: "FG01", name: "Parfum Melati" },
    location: { type: "WAREHOUSE", slug: "wh-1", name: "Gudang Pusat" },
    occurred_on: "2026-10-16",
    qty: 5,
    reason: "Pembalikan dokumen reject",
    notes: null,
    balances: {
        good: { before: 5, after: 10 },
        reject: { before: 5, after: 0 },
    },
    posting_group_id: "11111111-1111-4111-8111-111111111111",
    created_by: "tester@example.com",
    created_at: new Date("2026-10-16T10:00:00.000Z"),
    reversal_of: { slug: "rej-orig-1", document_number: "REJ-2026-0001" },
    reversed_by: null,
    attachments: [],
};

describe("FGRejectDetailDialog", () => {
    it("does not show reverse action button when document is a REVERSAL", () => {
        vi.mocked(rejectHooks.useRejectFG).mockReturnValue({
            reject: baseMockReject,
            rejects: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectDetailDialog
                open={true}
                onOpenChange={vi.fn()}
                slug="rej-reversal-1"
            />,
        );

        expect(screen.getByText("REJ-2026-0099")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /balik dokumen \(reverse\)/i })).toBeNull();
    });

    it("shows reverse action button when document is a POSTED RECLASSIFY without reversal", () => {
        const reclassifyReject: ResponseRejectFGDTO = {
            ...baseMockReject,
            slug: "rej-orig-1",
            document_number: "REJ-2026-0001",
            operation: "RECLASSIFY",
            reversal_of: null,
            reversed_by: null,
        };

        vi.mocked(rejectHooks.useRejectFG).mockReturnValue({
            reject: reclassifyReject,
            rejects: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectDetailDialog
                open={true}
                onOpenChange={vi.fn()}
                slug="rej-orig-1"
            />,
        );

        expect(screen.getByText("REJ-2026-0001")).toBeTruthy();
        expect(screen.getByRole("button", { name: /balik dokumen \(reverse\)/i })).toBeTruthy();
    });

    it("derives condition labels for REVERSAL document as GOOD (Bertambah) and REJECT (Berkurang)", () => {
        vi.mocked(rejectHooks.useRejectFG).mockReturnValue({
            reject: baseMockReject,
            rejects: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectDetailDialog
                open={true}
                onOpenChange={vi.fn()}
                slug="rej-reversal-1"
            />,
        );

        expect(screen.getByText("GOOD (Bertambah)")).toBeTruthy();
        expect(screen.getByText("REJECT (Berkurang)")).toBeTruthy();
    });

    it("derives condition labels for RECLASSIFY document as GOOD (Berkurang) and REJECT (Bertambah)", () => {
        const reclassifyReject: ResponseRejectFGDTO = {
            ...baseMockReject,
            slug: "rej-orig-1",
            document_number: "REJ-2026-0001",
            operation: "RECLASSIFY",
            balances: {
                good: { before: 10, after: 5 },
                reject: { before: 0, after: 5 },
            },
        };

        vi.mocked(rejectHooks.useRejectFG).mockReturnValue({
            reject: reclassifyReject,
            rejects: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        render(
            <FGRejectDetailDialog
                open={true}
                onOpenChange={vi.fn()}
                slug="rej-orig-1"
            />,
        );

        expect(screen.getByText("GOOD (Berkurang)")).toBeTruthy();
        expect(screen.getByText("REJECT (Bertambah)")).toBeTruthy();
    });

    it("calls reverse.mutateAsync with slug, expected_version, and trimmed reason on confirm (F16)", async () => {
        const mockMutateAsync = vi.fn().mockResolvedValue({
            ...baseMockReject,
            slug: "rev-1",
            operation: "REVERSAL",
        });
        vi.mocked(rejectHooks.useActionRejectFG).mockReturnValue({
            reverse: { mutateAsync: mockMutateAsync, isPending: false } as never,
            uploadAttachment: { mutateAsync: vi.fn(), isPending: false } as never,
            deleteAttachment: { mutateAsync: vi.fn(), isPending: false } as never,
            reverseIdempotencyKey: "test-key",
            resetReverseIdempotencyKey: vi.fn(),
        });

        const reclassifyReject: ResponseRejectFGDTO = {
            ...baseMockReject,
            slug: "rej-orig-1",
            document_number: "REJ-2026-0001",
            operation: "RECLASSIFY",
            version: 2,
            reversal_of: null,
            reversed_by: null,
        };

        vi.mocked(rejectHooks.useRejectFG).mockReturnValue({
            reject: reclassifyReject,
            rejects: undefined,
            isLoading: false,
            isError: false,
            isFetching: false,
            refetch: vi.fn(),
        });

        const onOpenChange = vi.fn();
        const onReversed = vi.fn();

        render(
            <FGRejectDetailDialog
                open={true}
                onOpenChange={onOpenChange}
                slug="rej-orig-1"
                onReversed={onReversed}
            />,
        );

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /balik dokumen \(reverse\)/i }));
        });

        const textarea = screen.getByPlaceholderText(/tuliskan alasan pembalikan/i);
        await act(async () => {
            fireEvent.change(textarea, { target: { value: "   Salah hitung stok   " } });
        });

        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /konfirmasi balik dokumen/i }));
        });

        expect(mockMutateAsync).toHaveBeenCalledWith({
            slug: "rej-orig-1",
            body: {
                expected_version: 2,
                reason: "Salah hitung stok",
            },
        });
    });
});


