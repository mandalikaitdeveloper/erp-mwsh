// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render as baseRender, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponsePurchasePaymentTermListSchema, ResponsePurchasePaymentTermSchema } from "@erp/shared/purchase/payment/payment.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { PURCHASE_PAYMENT_KEY } from "@/features/purchase/payment/payment.queries";
import { testUser } from "../tracking/render-with-store";

type Feed = {
    data?: { pages: unknown[] };
    isLoading: boolean;
    isError: boolean;
    isFetching: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => Promise<unknown>;
    refetch: () => Promise<unknown>;
};
const noop = () => Promise.resolve(undefined);
const detailMock = vi.fn((_slug: string | null) => ({ data: undefined as unknown, isError: false, isLoading: false }));
let feed: Feed;

vi.mock("@/features/purchase/payment/use.payment", () => ({
    usePaymentTermsFeed: () => feed,
    usePaymentSummary: () => ({ data: undefined, isLoading: false, isError: false, refetch: noop }),
}));
vi.mock("@/features/purchase/po/use.po", () => ({ usePurchaseOrderDetail: (slug: string | null) => detailMock(slug) }));
vi.mock("@tanstack/react-router", () => ({
    getRouteApi: () => ({ useSearch: () => ({ tab: "invoices" }), useNavigate: () => vi.fn() }),
    Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/purchase/payment/components/payment-filters", () => ({
    isPaymentFiltered: () => false,
    PaymentFilters: () => null,
}));
vi.mock("@/features/purchase/po/components/term-documents/term-document-panel", () => ({
    TermDocumentPanel: ({ open, poSlug, term, index, defaultType, onUploaded }: {
        open: boolean;
        poSlug: string;
        term: { slug: string };
        index: number;
        defaultType?: string;
        onUploaded?: () => void;
    }) =>
        open ? (
            <div role="dialog" aria-label="Tambah Dokumen" data-po={poSlug} data-term={term.slug} data-index={index} data-type={defaultType}>
                <button type="button" onClick={() => onUploaded?.()}>Simpan dummy</button>
            </div>
        ) : null,
}));

import { PaymentPage } from "@/features/purchase/payment/components/payment-page";

const row = ResponsePurchasePaymentTermSchema.parse({
    po: { slug: "po-a", po_number: "PO-A" },
    supplier: { slug: "sup-a", name: "PT Aroma" },
    category: "LOCAL",
    currency: "IDR",
    po_remaining_amount: 40_000_000,
    term_slug: "term-2",
    term_number: 2,
    term_count: 3,
    due_date: "2027-01-15",
    days_to_due: 0,
    amount: 40_000_000,
    paid_amount: 0,
    remaining_amount: 40_000_000,
    remaining_amount_idr: 40_000_000,
    status: "DUE_TODAY",
    flags: { partially_paid: false, missing_invoice: true },
    invoices: [],
});
const poDetail = {
    slug: "po-a",
    payment_terms: [
        { slug: "term-1", percent_of_total: 30, due_date: "2026-12-15", amount: 10, amount_idr: 10, status: "PAID", paid_at: "2026-12-15" },
        { slug: "term-2", percent_of_total: 40, due_date: "2027-01-15", amount: 40, amount_idr: 40, status: "UNPAID", paid_at: null },
    ],
};

class FakeObserver {
    constructor(public callback: IntersectionObserverCallback) {}
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
}

let client: QueryClient;

function renderPage(permissions: string[]) {
    const store = createStore();
    store.set(currentUserAtom, testUser(permissions));
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}><Provider store={store}>{children}</Provider></QueryClientProvider>
    );
    return baseRender(<PaymentPage />, { wrapper: Wrapper });
}

const ALLOWED = [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead, poPermission("LOCAL", "document")];

beforeEach(() => {
    detailMock.mockReset();
    detailMock.mockImplementation((slug) => ({ data: slug === "po-a" ? poDetail : undefined, isError: false, isLoading: false }));
    feed = {
        data: { pages: [ResponsePurchasePaymentTermListSchema.parse({ items: [row], total: 1, page: 1, take: 50 })] },
        isLoading: false,
        isError: false,
        isFetching: false,
        hasNextPage: false,
        isFetchingNextPage: false,
        fetchNextPage: noop,
        refetch: noop,
    };
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("Unggah Invoice mounts the panel Tambah Dokumen (BR11, N5)", () => {
    test("the panel is closed until the button is clicked", () => {
        renderPage(ALLOWED);
        expect(screen.queryByRole("dialog", { name: "Tambah Dokumen" })).toBeNull();
    });

    test("Unggah Invoice opens the panel for the term of the row with Invoice Supplier preselected", () => {
        renderPage(ALLOWED);
        fireEvent.click(screen.getByRole("button", { name: "Unggah Invoice" }));
        const panel = screen.getByRole("dialog", { name: "Tambah Dokumen" });
        expect(panel.getAttribute("data-po")).toBe("po-a");
        expect(panel.getAttribute("data-term")).toBe("term-2");
        expect(panel.getAttribute("data-index")).toBe("1");
        expect(panel.getAttribute("data-type")).toBe("SUPPLIER_INVOICE");
        expect(detailMock).toHaveBeenCalledWith("po-a");
    });

    test("a saved upload invalidates the payment reads", () => {
        const invalidate = vi.spyOn(client, "invalidateQueries");
        renderPage(ALLOWED);
        fireEvent.click(screen.getByRole("button", { name: "Unggah Invoice" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan dummy" }));
        const kinds = invalidate.mock.calls.map((call) => call[0]?.queryKey);
        expect(kinds).toEqual(["summary", "terms", "payments", "forecast"].map((kind) => [PURCHASE_PAYMENT_KEY, kind]));
    });
});
