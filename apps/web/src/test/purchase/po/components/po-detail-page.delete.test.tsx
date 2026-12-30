/** @vitest-environment jsdom */
// The detail page of a draft and the Hapus Draf dialog (T63, T65): every way out of "Draft sudah dihapus" leads to the list (P2-R1-F4),
// the real detail guard decides on the read key of the PO category (P2-R1-F11), and the reason is optional for a draft without a
// Recommendation line (P2-R1-F12). The attempt lives in the dialog (user decision 2026-12-25).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRouteWithContext, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { Route as EditRoute } from "@/app/(application)/purchase/po/$slug/edit";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";
import { buildPurchaseOrder } from "../fixtures";

const detail = vi.fn();
const deleteDraft = vi.fn();
vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detail(...args),
    deleteDraft: (...args: unknown[]) => deleteDraft(...args),
    getPurchaseSettings: async () => ({ po_approval_enabled: false }),
    getApprovalPolicy: async () => ({ po_approval_enabled: false, revision: "inherited:disabled" }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(async (path: string) => path === "/master/exchange-rates"
        ? { id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: "2026-11-25T00:00:00Z", stale: false }
        : { items: [], total: 0, page: 1, take: 100, query: {} }),
}));

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const READ_LOCAL = "purchase:po:local:read";
const DELETE_LOCAL = "purchase:po:local:delete";
const READ_IMPORT = "purchase:po:import:read";
const draft = (over: Record<string, unknown> = {}) => ({
    ...buildPurchaseOrder({ status: "DRAFT", itemLines: [{ slug: "poi-a", sku: "SHR-10", qty: 3, price: 1000 }] }),
    category: "LOCAL" as const,
    has_recommendation_lines: true,
    recommendation_lines: { "poi-a": { priority: "PRIORITY" as const, source_units: [{ label: "FFO Januari 2027", work_order_ids: [7] }] } },
    ...over,
});
const lost = () => new ApiOutcomeUnknownError("network", new Error("offline"));
const notFound = () => new ApiClientError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" });

// `afterEdit`: the history holds the edit route first and the detail route second, as after "edit, then detail"; the edit route
// runs the real loader and shows a marker text, so a browser back can be followed (R8-F3).
function renderPage(permissions: string[], po = draft(), afterEdit = false) {
    detail.mockReset().mockResolvedValue(po);
    const root = createRootRouteWithContext<{ store: ReturnType<typeof createStore>; queryClient: QueryClient }>()({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const errorComponent = ({ error }: { error: unknown }) => <p role="alert">{error instanceof Error ? error.message : "error"}</p>;
    const route = createRoute({
        getParentRoute: () => application,
        path: "/purchase/po/$slug/",
        component: PurchaseOrderDetailPage,
        errorComponent,
    });
    const edit = createRoute({
        getParentRoute: () => application,
        path: "/purchase/po/$slug/edit",
        loader: (args) => (EditRoute.options.loader as (loaderArgs: unknown) => unknown)(args),
        component: () => <p>Formulir edit draf</p>,
        errorComponent,
    });
    const history = createMemoryHistory(afterEdit
        ? { initialEntries: [`/purchase/po/${po.slug}/edit`, `/purchase/po/${po.slug}/`], initialIndex: 1 }
        : { initialEntries: [`/purchase/po/${po.slug}/`] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([route, edit])]), history, context: { store, queryClient: client } });
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "A", last_name: null, photo: null } });
    const view = render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return { ...view, client, router, po, store, permissions };
}

const openDeleteDialog = async () => {
    fireEvent.keyDown(await screen.findByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Draf" }));
};

beforeEach(() => { deleteDraft.mockReset(); });
afterEach(cleanup);

describe("every way out of 'Draft sudah dihapus' leads to the list (P2-R1-F4)", () => {
    const reachGone = async () => {
        deleteDraft.mockRejectedValueOnce(lost()).mockRejectedValueOnce(notFound());
        const view = renderPage([READ_LOCAL, DELETE_LOCAL]);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await screen.findByText("Draft sudah dihapus");
        return view;
    };

    test("Escape closes the message and goes to the list, not back to the cached detail", async () => {
        const { router } = await reachGone();
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        await waitFor(() => expect(router.state.location.pathname).toBe("/purchase/draft/local"));
    });

    // R7-F1: the page observes the detail while the message shows. A removed entry makes it rebuild the query, answer 404, and drop the
    // dialog with its message, so the entry stays until the page unmounts. The loaders refuse the slug meanwhile (the hook tests).
    test("the message survives a render of the page, and the deleted draft leaves no cached detail once the page unmounts", async () => {
        const { client, po, store, permissions, unmount } = await reachGone();
        expect(client.getQueryData(purchasePoKeys.detail(po.slug))).toBeDefined();
        await act(async () => {
            store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [...permissions], profile: { first_name: "A", last_name: null, photo: null } });
        });
        expect(screen.getByText("Draft sudah dihapus")).toBeDefined();
        unmount();
        expect(client.getQueryData(purchasePoKeys.detail(po.slug))).toBeUndefined();
    });

    // R8-F3: the history holds "edit, then detail". The draft is deleted on the detail page, then the user goes back.
    test("a browser back from the detail to the edit route does not show the form of the deleted draft", async () => {
        deleteDraft.mockRejectedValueOnce(lost()).mockRejectedValueOnce(notFound());
        const { router, client, po } = renderPage([READ_LOCAL, DELETE_LOCAL], draft(), true);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await screen.findByText("Draft sudah dihapus");
        // The edit entry was never loaded, and the detail of the draft sits in the cache until the page unmounts.
        expect(client.getQueryData(purchasePoKeys.detail(po.slug))).toBeDefined();

        await act(async () => { router.history.back(); });

        expect((await screen.findByRole("alert")).textContent).toContain("Purchase Order tidak ditemukan");
        expect(screen.queryByText("Formulir edit draf")).toBeNull();
        expect(router.state.location.pathname).toBe(`/purchase/po/${po.slug}/edit`);
    });

    test("'Periksa Data' that finds the draft gone offers the list too", async () => {
        deleteDraft.mockRejectedValueOnce(lost());
        const { router } = renderPage([READ_LOCAL, DELETE_LOCAL]);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        await screen.findByText("Status penyimpanan belum pasti");
        detail.mockRejectedValue(notFound());
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Periksa Data" })); });
        fireEvent.click(await screen.findByRole("button", { name: "Kembali ke Daftar" }));
        await waitFor(() => expect(router.state.location.pathname).toBe("/purchase/draft/local"));
    });
});

describe("the real detail guard follows the read key of the PO category (P2-R1-F11, FU01, AC29)", () => {
    test("a PO of LOCAL with a token that holds the IMPORT read key only: the guard refuses and 'Sumber' does not render", async () => {
        renderPage([READ_IMPORT]);
        expect((await screen.findByRole("alert")).textContent).toContain("Permission required");
        expect(screen.queryByRole("columnheader", { name: "Sumber" })).toBeNull();
        expect(screen.queryByText("FFO Januari 2027")).toBeNull();
    });

    test("the LOCAL read key opens the detail and shows 'Sumber' (regression)", async () => {
        renderPage([READ_LOCAL]);
        fireEvent.click(await screen.findByRole("button", { name: "Lihat Rincian" }));
        expect(await screen.findByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText("FFO Januari 2027 · WO 7")).toBeDefined();
    });
});

describe("the reason is optional for a draft without a Recommendation line (P2-R1-F12, BR17)", () => {
    test("the dialog shows 'Alasan (opsional)', an empty submit sends the version alone, and 'Sumber' is absent", async () => {
        deleteDraft.mockResolvedValue({ deleted_slug: "x", matched_version: 1 });
        const { po, router } = renderPage([READ_LOCAL, DELETE_LOCAL], draft({ has_recommendation_lines: false, recommendation_lines: undefined }));
        expect(screen.queryByRole("columnheader", { name: "Sumber" })).toBeNull();
        await openDeleteDialog();

        expect(await screen.findByText("Alasan (opsional)")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));

        await waitFor(() => expect(deleteDraft).toHaveBeenCalledTimes(1));
        expect(deleteDraft.mock.calls[0]?.[1]).toEqual({ expected_version: po.version });
        await waitFor(() => expect(router.state.location.pathname).toBe("/purchase/draft/local"));
    });
});
