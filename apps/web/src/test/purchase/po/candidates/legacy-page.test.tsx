/** @vitest-environment jsdom */
// T47, BR17, AC32: the page "Kandidat WO Lama" at /purchase/candidates. It lists unfinished legacy units of one category
// and shows the empty state when there is none, also when the category read answers 403 (ui.md → Kandidat WO Lama).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => granted.has(permission), hasAny: (keys: readonly string[]) => keys.some((key) => granted.has(key)) }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));

import { ApiClientError, apiFetch } from "@/lib/api";
import { LegacyCandidatesPage } from "@/features/purchase/po/candidates/components/legacy-candidates-page";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "./item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const LOCAL_PATH = "/purchase/po/candidates/general/local";
const EMPTY_TITLE = "Tidak ada unit lama yang belum selesai";
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

const legacyRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 11, year: 2026, approved_qty: 30, allocated_qty: 0, remaining_qty: 30, work_order_flow: "LEGACY",
    work_order_id: 7, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 30, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
};
const newFlowRow: ResponsePurchaseRmCandidateBucketDTO = { ...legacyRow, ...itemFields("rm-n", "RM Baru", "RM-N"), work_order_id: 8, work_order_flow: "RECOMMENDATION" };
const approversPayload = { approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] };
const suppliersPayload = { ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] };
const LOCAL_KEYS = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localCandidateApprove];

/** Answers the list of one path and the side reads of the card; any other path fails the test. */
function answer(listPath: string, list: () => Promise<unknown>) {
    apiFetchMock.mockImplementation((path) => {
        const url = String(path);
        if (url === listPath) return list();
        if (url.endsWith("/approvers")) return Promise.resolve(approversPayload);
        if (url === `${listPath}/${itemIdOf("rm-a")}/suppliers`) return Promise.resolve(suppliersPayload);
        return Promise.reject(new Error(`unexpected ${url}`));
    });
}
const renderPage = (search: { category?: "FRAGRANCE" | "IMPORT" | "LOCAL" } = {}) =>
    render(<LegacyCandidatesPage search={{ month: 11, year: 2026, ...search }} onPatchSearch={vi.fn()} />, { wrapper });

beforeEach(() => {
    apiFetchMock.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set();
});
afterEach(() => {
    cleanup();
    client.clear();
});

describe("Kandidat WO Lama (AC32)", () => {
    test("one unfinished legacy unit shows in the table with its way to Tambah ke PO", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.resolve([legacyRow]));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText("RM-A")).toBeDefined();
        expect(screen.getByText("Kandidat WO Lama")).toBeDefined();
        expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        expect(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" })).toBeDefined();
    });

    test("0 units shows the empty state with its text", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.resolve([]));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText(EMPTY_TITLE)).toBeDefined();
        expect(screen.getByText("Semua unit lama sudah teralokasi penuh.")).toBeDefined();
    });

    test("a 403 of the category shows the empty state, not the access error", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" })));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText(EMPTY_TITLE)).toBeDefined();
        expect(screen.queryByText(/Anda tidak punya akses/)).toBeNull();
    });

    test("a new-flow row is not a legacy unit: the page shows the empty state and no row", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.resolve([newFlowRow]));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText(EMPTY_TITLE)).toBeDefined();
        expect(screen.queryByText("RM-N")).toBeNull();
    });

    test("a legacy row stays when a new-flow row sits beside it, and the new-flow row is hidden", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.resolve([legacyRow, newFlowRow]));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText("RM-A")).toBeDefined();
        expect(screen.queryByText("RM-N")).toBeNull();
    });

    test("without a category in the URL the page opens the first category of the picker", async () => {
        // FRAGRANCE has the candidate key but no read key, so the picker starts at LOCAL.
        granted = new Set([...LOCAL_KEYS, PERMISSIONS.purchase.fragranceCandidateApprove]);
        answer(LOCAL_PATH, () => Promise.resolve([legacyRow]));
        renderPage();

        expect(await screen.findByText("RM-A")).toBeDefined();
        await waitFor(() => expect(apiFetchMock.mock.calls.some(([path]) => String(path) === LOCAL_PATH)).toBe(true));
        expect(apiFetchMock.mock.calls.some(([path]) => String(path) === "/purchase/po/candidates/fragrance")).toBe(false);
    });

    // BB65: the loading and error states of the category read.
    test("while the read loads, the page shows the skeleton and not the empty state", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => new Promise(() => {}));
        const { container } = renderPage({ category: "LOCAL" });

        await waitFor(() => expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull());
        expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
    });

    test("a read error that is not 403 shows the error state with Coba lagi", async () => {
        granted = new Set(LOCAL_KEYS);
        answer(LOCAL_PATH, () => Promise.reject(new ApiClientError(500, "Server error", { code: "INTERNAL" })));
        renderPage({ category: "LOCAL" });

        expect(await screen.findByText("Gagal memuat Kebutuhan dari WO")).toBeDefined();
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeDefined();
        expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
    });

    test("a token with no candidate-and-read pair sends no list read and shows the empty state", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead]);
        renderPage();

        expect(await screen.findByText(EMPTY_TITLE)).toBeDefined();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});
