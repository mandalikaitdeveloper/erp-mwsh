/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getDefaultStore } from "jotai";
import { notificationAtom } from "@/shared/store";
import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: permissionMock.has, hasAny: (keys: PermissionKey[]) => keys.some(permissionMock.has), hasAll: (keys: PermissionKey[]) => keys.every(permissionMock.has) }),
}));
const apiFetchMock = vi.mocked(apiFetch);

function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{children}</QueryClientProvider>;
}

const candidate = (id: number, patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}): ResponsePurchaseRmCandidateBucketDTO => ({
    rm_slug: `rm-${id}`, rm_code: `RM-${id}`, rm_name: `RM ${id}`, uom: "KG",
    month: 8, year: 2026, approved_qty: 100,
    work_order_id: id, work_order_version: 1,
    work_order_status: "DRAFT", work_order_quantity: 100, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
    ...patch,
});

function Screen({ rows, viewKey = "2026-8" }: { rows: ResponsePurchaseRmCandidateBucketDTO[]; viewKey?: string }) {
    return <RmCandidatesList scope="LOCAL" viewKey={viewKey} title="RM Local" subtitle="Daftar" data={rows} isLoading={false} isError={false} refetch={() => undefined}
        readPerm={PERMISSIONS.purchase.localRead} createPerm={PERMISSIONS.purchase.localWrite} />;
}

const checkbox = (name: string) => screen.getByRole("checkbox", { name });

beforeEach(() => {
    apiFetchMock.mockReset();
    permissionMock.has.mockReset();
    permissionMock.has.mockReturnValue(true);
});

describe("Purchase Draft bulk Work Order approve (AC24, AC25)", () => {
    test("only DRAFT rows without a correction get a checkbox", () => {
        const correction = { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null };
        render(<Screen rows={[candidate(1), candidate(2, { work_order_status: "APPROVED" }), candidate(3, { correction })]} />, { wrapper: Wrapper });
        expect(screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" })).toBeDefined();
        expect(screen.queryByRole("checkbox", { name: "Pilih RM 2 untuk approve" })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: "Pilih RM 3 untuk approve" })).toBeNull();
    });

    test("a user without candidate-approve sees no checkbox and no approve button", () => {
        permissionMock.has.mockImplementation((perm) => perm !== PERMISSIONS.purchase.localCandidateApprove);
        render(<Screen rows={[candidate(1)]} />, { wrapper: Wrapper });
        expect(screen.queryByRole("checkbox")).toBeNull();
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
    });

    test("ticking rows shows 'Approve terpilih (n)' and sends one bulk call with every id and version", async () => {
        apiFetchMock.mockResolvedValueOnce({
            approved_count: 2, failed_count: 0,
            results: [1, 2].map((id) => ({ work_order_id: id, status: "APPROVED", code: null, message: null, work_order: { id, version: 2, status: "APPROVED", quantity: 100, approved_by: "a@b.c", approved_at: null } })),
        });
        render(<Screen rows={[candidate(1), candidate(2, { work_order_version: 4 })]} />, { wrapper: Wrapper });
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
        fireEvent.click(checkbox("Pilih RM 1 untuk approve"));
        fireEvent.click(checkbox("Pilih RM 2 untuk approve"));
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (2)" }));
        await waitFor(() => expect(apiFetchMock.mock.calls).toEqual([[
            "/purchase/po/candidates/general/local/work-order/approve-bulk",
            { method: "POST", json: { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 4 }] } },
        ]]));
        await waitFor(() => expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull());
    });

    test("a partial result keeps the failed row ticked with its message and drops the approved one (AC25)", async () => {
        apiFetchMock.mockResolvedValueOnce({
            approved_count: 1, failed_count: 1,
            results: [
                { work_order_id: 1, status: "APPROVED", code: null, message: null, work_order: { id: 1, version: 2, status: "APPROVED", quantity: 100, approved_by: "a@b.c", approved_at: null } },
                { work_order_id: 2, status: "FAILED", code: "STALE_RM_WORK_ORDER", message: "Work Order berubah. Muat ulang sebelum approve", work_order: null },
            ],
        });
        render(<Screen rows={[candidate(1), candidate(2)]} />, { wrapper: Wrapper });
        fireEvent.click(checkbox("Pilih RM 1 untuk approve"));
        fireEvent.click(checkbox("Pilih RM 2 untuk approve"));
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (2)" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Work Order berubah. Muat ulang sebelum approve");
        expect(screen.getByRole("button", { name: "Approve terpilih (1)" })).toBeDefined();
        expect(checkbox("Pilih RM 2 untuk approve").getAttribute("aria-checked")).toBe("true");
        expect(checkbox("Pilih RM 1 untuk approve").getAttribute("aria-checked")).toBe("false");
    });


    test("2 approved + 1 failed: toast, status after refetch, and the failed-row message (s3-F2)", async () => {
        const ok = (id: number) => ({ work_order_id: id, status: "APPROVED", code: null, message: null, work_order: { id, version: 2, status: "APPROVED", quantity: 100, approved_by: "a@b.c", approved_at: null } });
        apiFetchMock.mockResolvedValueOnce({
            approved_count: 2, failed_count: 1,
            results: [ok(1), ok(2), { work_order_id: 3, status: "FAILED", code: "STALE_RM_WORK_ORDER", message: "Work Order berubah. Muat ulang sebelum approve", work_order: null }],
        });
        const { rerender } = render(<Screen rows={[candidate(1), candidate(2), candidate(3)]} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" }));
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (3)" }));
        await waitFor(() => expect(getDefaultStore().get(notificationAtom).message).toBe("2 disetujui, 1 gagal"));
        // Refetch: 1 and 2 are APPROVED, 3 is DRAFT at a newer version.
        rerender(<Screen rows={[candidate(1, { work_order_status: "APPROVED" }), candidate(2, { work_order_status: "APPROVED" }), candidate(3, { work_order_version: 6 })]} />);
        expect((await screen.findByRole("alert")).textContent).toBe("Work Order berubah. Muat ulang sebelum approve");
        expect(screen.getByRole("button", { name: "Approve terpilih (1)" })).toBeDefined();
        expect(screen.queryByRole("checkbox", { name: "Pilih RM 1 untuk approve" })).toBeNull();
        expect(checkbox("Pilih RM 3 untuk approve").getAttribute("aria-checked")).toBe("true");
        apiFetchMock.mockResolvedValueOnce({ approved_count: 1, failed_count: 0, results: [ok(3)] });
        fireEvent.click(screen.getByRole("button", { name: "Approve terpilih (1)" }));
        await waitFor(() => expect(apiFetchMock.mock.calls[1]?.[1]).toEqual({ method: "POST", json: { rows: [{ work_order_id: 3, expected_version: 6 }] } }));
    });

    test("a period change drops the selection: the same rm_slug with another Work Order id is not approved (s2-F1)", () => {
        const { rerender } = render(<Screen rows={[candidate(1)]} viewKey="2026-8" />, { wrapper: Wrapper });
        fireEvent.click(checkbox("Pilih RM 1 untuk approve"));
        expect(screen.getByRole("button", { name: "Approve terpilih (1)" })).toBeDefined();
        rerender(<Screen rows={[{ ...candidate(1), work_order_id: 99, month: 9 }]} viewKey="2026-9" />);
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
        expect(checkbox("Pilih RM 1 untuk approve").getAttribute("aria-checked")).toBe("false");
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("'Pilih semua' ticks the eligible rows of the page and a second click clears them", () => {
        render(<Screen rows={[candidate(1), candidate(2), candidate(3, { work_order_status: "APPROVED" })]} />, { wrapper: Wrapper });
        const selectAll = () => screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" });
        fireEvent.click(selectAll());
        expect(screen.getByRole("button", { name: "Approve terpilih (2)" })).toBeDefined();
        // The columns rebuild with the selection, so the header checkbox is a new node; query it again.
        expect(selectAll().getAttribute("aria-checked")).toBe("true");
        fireEvent.click(selectAll());
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
    });
});
