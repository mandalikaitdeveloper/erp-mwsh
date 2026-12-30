/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryPurchaseOrderApprovalDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder } from "@/test/purchase/po/fixtures";

const listApprovals = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ children, to, params, "aria-label": label }: { children: ReactNode; to: string; params?: { slug: string }; "aria-label"?: string }) =>
            <a href={params ? to.replace("$slug", params.slug) : to} aria-label={label}>{children}</a>,
        useNavigate: () => vi.fn(),
        useRouter: () => ({ invalidate: vi.fn(() => Promise.resolve()) }),
        useRouterState: () => ({}),
    };
});

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/po.service")>();
    return { ...actual, listApprovals };
});

import { PurchaseOrderApprovalPage } from "@/features/purchase/po/components/approval-route";
import { PurchaseOrderApprovalTable } from "@/features/purchase/po/components/po-approval-table";

type ApprovalPage = PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>;

const TITLE = "Persetujuan PO";
const ERROR_TEXT = "Gagal memuat data persetujuan PO. Silakan coba lagi.";
const SEARCH_PLACEHOLDER = "Cari nomor PO, SKU, atau nama item";

function pageOf(page: number, supplierName: string): ApprovalPage {
    const base = buildPurchaseOrder();
    const query: QueryPurchaseOrderApprovalDTO = { page, take: 25 };
    return { items: [{ ...base, supplier: { ...base.supplier, name: supplierName } }], total: 50, page, take: 25, query };
}

function renderPage(search: QueryPurchaseOrderApprovalDTO, permissions: string[] = []) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, {
        id: "u1", email: "approver@example.com", role: "STAFF", status: "ACTIVE",
        permissions: [PERMISSIONS.purchase.localApprove, ...permissions],
        profile: { first_name: "Ari", last_name: null, photo: null },
    });
    const tree = (value: QueryPurchaseOrderApprovalDTO) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>
                <PurchaseOrderApprovalPage search={value} />
            </QueryClientProvider>
        </Provider>
    );
    const view = render(tree(search));
    return { ...view, showSearch: (value: QueryPurchaseOrderApprovalDTO) => view.rerender(tree(value)) };
}

const skeletonCount = () => document.querySelectorAll('[data-slot="skeleton"]').length;

beforeEach(() => {
    listApprovals.mockReset();
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("PO approval inbox", () => {
    it("preserves the PO, warning and detail target when switching from grid to cards", async () => {
        vi.stubGlobal("innerWidth", 1024);
        const response = pageOf(1, "Supplier Lokal");
        const po = response.items[0]!;
        po.supplier_changed = true;
        po.pending_submission = { submitted_by: "buyer@example.com", submitted_at: new Date(), submission_no: 1 };
        listApprovals.mockResolvedValue(response);
        renderPage({ page: 1, take: 25 }, [PERMISSIONS.purchase.localRead]);
        const detail = () => screen.getByRole("link", { name: "Lihat detail Draft po-new" });
        expect(await screen.findByText("Supplier Lokal")).toBeTruthy();
        expect(screen.getByRole("table")).toBeTruthy();
        expect(detail().getAttribute("href")).toBe("/purchase/po/po-new");
        vi.stubGlobal("innerWidth", 390);
        fireEvent.resize(window);
        expect(await screen.findByRole("article")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getByText("Supplier diubah")).toBeTruthy();
        expect(screen.getByText("buyer@example.com")).toBeTruthy();
        expect(screen.getByText("Rp50.000")).toBeTruthy();
        expect(detail().getAttribute("href")).toBe("/purchase/po/po-new");
        expect(listApprovals).toHaveBeenCalledTimes(1);
    });

    it.each([768, 1440])("shows foreign totals without detail links for an approver without read at %i px", async (width) => {
        vi.stubGlobal("innerWidth", width);
        listApprovals.mockResolvedValue({ ...pageOf(1, ""), items: [buildPurchaseOrder({ currency: "USD" })] });
        renderPage({ page: 1, take: 25 }, [PERMISSIONS.purchase.importRead]);
        expect(await screen.findByText(/USD .*50\.000,00/)).toBeTruthy();
        expect(screen.getByText("Draft po-new")).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("shows the filtered total and keeps a single search field when results arrive", async () => {
        listApprovals.mockResolvedValue(pageOf(1, "Supplier Lokal"));
        renderPage({ page: 1, take: 25, category: "LOCAL" });
        const search = screen.getByRole("textbox", { name: SEARCH_PLACEHOLDER });
        expect(await screen.findByRole("heading", { name: "Menunggu keputusan Anda (50)" })).toBeTruthy();
        expect(screen.getByRole("textbox")).toBe(search);
        expect(screen.getByRole("combobox", { name: "Kategori PO" }).textContent).toContain("Lokal");
        expect(screen.getByRole("button", { name: "Kolom" })).toBeTruthy();
    });

    it.each([{}, { search: "abc" }])("distinguishes an expired page from an empty approval inbox for %j", async (query) => {
        listApprovals.mockResolvedValue({ ...pageOf(3, ""), items: [] });
        renderPage({ page: 3, take: 25, ...query });
        expect(await screen.findByText("Tidak ada catatan di halaman ini.")).toBeTruthy();
        expect(screen.getByRole("heading", { name: "Menunggu keputusan Anda (50)" })).toBeTruthy();
        expect(screen.queryByText(/PO yang Anda ajukan sendiri/)).toBeNull();
    });

    it.each([
        [{}, "Tidak ada PO yang menunggu keputusan Anda."],
        [{ search: "abc" }, "Tidak ada PO yang cocok dengan pencarian atau filter ini."],
    ] as const)("explains an empty response for %j", async (query, message) => {
        listApprovals.mockResolvedValue({ ...pageOf(1, ""), total: 0, items: [] });
        renderPage({ page: 1, take: 25, ...query });
        const status = (await screen.findByText(message)).closest('[role="status"]');
        expect(status).toBeTruthy();
        const hint = screen.queryByText("PO yang Anda ajukan sendiri dapat dipantau melalui tab Waiting Approval.");
        if ("search" in query) expect(hint).toBeNull();
        else expect(status?.contains(hint)).toBe(true);
        expect(status?.querySelector("button, a")).toBeNull();
        expect(screen.getByRole("textbox")).toBeTruthy();
    });
});

describe("PO approvals list error state (BR3, D3 row 26)", () => {
    it("shows the exact text and Coba Lagi in the table area, and keeps the title and the search field", async () => {
        listApprovals.mockRejectedValue(new ApiClientError(500, "Internal error"));

        renderPage({ page: 1, take: 25 });

        expect(await screen.findByText(ERROR_TEXT)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeTruthy();
        expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
        expect(screen.getByPlaceholderText(SEARCH_PLACEHOLDER)).toBeTruthy();
        expect(screen.queryByText(/Internal error/)).toBeNull();
    });

    it("fetches the list again on Coba Lagi and shows the rows when the API answers", async () => {
        listApprovals.mockRejectedValueOnce(new ApiClientError(500, "Internal error")).mockResolvedValue(pageOf(1, "Supplier Baru"));

        renderPage({ page: 1, take: 25 });
        fireEvent.click(await screen.findByRole("button", { name: "Coba Lagi" }));

        expect(await screen.findByText("Supplier Baru")).toBeTruthy();
        expect(listApprovals).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
    });

    it("shows the error before any row, even when the table has rows", () => {
        render(
            <PurchaseOrderApprovalTable
                data={pageOf(1, "Supplier Lama").items}
                total={1}
                page={1}
                pageSize={25}
                isLoading={false}
                isError
                onRetry={vi.fn()}
                onPageChange={vi.fn()}
                onPageSizeChange={vi.fn()}
            />,
        );

        expect(screen.getByText(ERROR_TEXT)).toBeTruthy();
        expect(screen.queryByText("Supplier Lama")).toBeNull();
    });

    it("calls onRetry once when the user clicks Coba Lagi", () => {
        const onRetry = vi.fn();
        render(
            <PurchaseOrderApprovalTable
                data={[]}
                total={0}
                page={1}
                pageSize={25}
                isLoading={false}
                isError
                onRetry={onRetry}
                onPageChange={vi.fn()}
                onPageSizeChange={vi.fn()}
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));

        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});

describe("PO approvals filter Jenis (PU3 T51, FD04)", () => {
    it("shows the filter Jenis with the kind of the URL and asks the API for that kind, paged 25", async () => {
        listApprovals.mockResolvedValue(pageOf(1, "Supplier Revisi"));

        renderPage({ page: 1, take: 25, kind: "REVISION" });

        expect(await screen.findByText("Supplier Revisi")).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Jenis" }).textContent).toBe("Revisi");
        expect(listApprovals).toHaveBeenCalledWith({ page: 1, take: 25, kind: "REVISION" });
    });

    it("shows all kinds when the URL has no kind", async () => {
        listApprovals.mockResolvedValue(pageOf(1, "Supplier Semua"));

        renderPage({ page: 1, take: 25 });

        expect(await screen.findByText("Supplier Semua")).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Jenis" }).textContent).toBe("Semua Jenis");
    });
});

describe("PO approvals list loading state (BR1, BR2, BR6)", () => {
    it("shows TableSkeleton in the table area on a first load, with the title and the search field", () => {
        listApprovals.mockReturnValue(new Promise(() => {}));

        renderPage({ page: 1, take: 25 });

        expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
        expect(screen.getByPlaceholderText(SEARCH_PLACEHOLDER)).toBeTruthy();
        expect(skeletonCount()).toBeGreaterThan(0);
        expect(screen.queryByText(ERROR_TEXT)).toBeNull();
    });

    // ASSUMPTION `keepPreviousData`: poQueries.approvals sets `placeholderData: keepPreviousData`.
    it("keeps the old rows and shows no skeleton while the next page loads", async () => {
        listApprovals.mockResolvedValueOnce(pageOf(1, "Supplier Halaman Satu"));
        const view = renderPage({ page: 1, take: 25 });
        expect(await screen.findByText("Supplier Halaman Satu")).toBeTruthy();

        listApprovals.mockReturnValue(new Promise(() => {}));
        view.showSearch({ page: 2, take: 25 });

        await waitFor(() => expect(listApprovals).toHaveBeenCalledTimes(2));
        expect(screen.getByText("Supplier Halaman Satu")).toBeTruthy();
        expect(skeletonCount()).toBe(0);
        expect(screen.getByRole("heading", { name: TITLE })).toBeTruthy();
        expect(screen.getByPlaceholderText(SEARCH_PLACEHOLDER)).toBeTruthy();
    });
});
