/** @vitest-environment jsdom */
// The detail page of a draft and the Hapus Draf flow (T63, T65): the page holds the delete attempt from the first send
// (P2-R1-F3), every way out of "Draft sudah dihapus" leads to the list (P2-R1-F4), the real detail guard decides on the
// read key of the PO category (P2-R1-F11), and the reason is optional for a draft without a Recommendation line (P2-R1-F12).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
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
const notFound = () => new ApiClientError(404, "PO tidak ditemukan", { success: false, code: "NOT_FOUND" });

function renderPage(permissions: string[], po = draft()) {
    detail.mockReset().mockResolvedValue(po);
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const route = createRoute({
        getParentRoute: () => application,
        path: "/purchase/po/$slug/",
        component: PurchaseOrderDetailPage,
        errorComponent: ({ error }) => <p role="alert">{error instanceof Error ? error.message : "error"}</p>,
    });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([route])]), history: createMemoryHistory({ initialEntries: [`/purchase/po/${po.slug}/`] }) });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "A", last_name: null, photo: null } });
    const view = render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return { ...view, client, router, po };
}

const openDeleteDialog = async () => {
    fireEvent.keyDown(await screen.findByRole("button", { name: /aksi lainnya/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus Draf" }));
};

beforeEach(() => { deleteDraft.mockReset(); });
afterEach(cleanup);

describe("the page holds the delete attempt (P2-R1-F3)", () => {
    test("a lost answer, then a detail refetch that answers 404: the status, the check, and 'Kirim Ulang' stay on screen", async () => {
        deleteDraft.mockRejectedValueOnce(lost());
        const { client, po } = renderPage([READ_LOCAL, DELETE_LOCAL]);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();

        // The refetch finds the draft gone: the detail itself cannot render any more.
        detail.mockRejectedValue(notFound());
        await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });

        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(screen.queryByText("Gagal memuat PO.")).toBeNull();

        // "Kirim Ulang" sends the first body again. A 404 proves the first request: the list is the only exit.
        deleteDraft.mockRejectedValueOnce(notFound());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Draft sudah dihapus")).toBeDefined();
        expect(deleteDraft.mock.calls[1]?.[1]).toEqual(deleteDraft.mock.calls[0]?.[1]);
        expect(deleteDraft.mock.calls[0]?.[1]).toEqual({ expected_version: po.version, reason: "Salah supplier" });
    });

    test("'Periksa Data' on the recovery panel finds the draft gone and offers the list", async () => {
        deleteDraft.mockRejectedValueOnce(lost());
        const { client, po, router } = renderPage([READ_LOCAL, DELETE_LOCAL]);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        await screen.findByText("Status penyimpanan belum pasti");
        detail.mockRejectedValue(notFound());
        await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });

        // The router settles the route after the failed refetch; the panel is queried again once it has.
        await screen.findByRole("button", { name: "Periksa Data" });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kembali ke Daftar" }));

        await waitFor(() => expect(router.state.location.pathname).toBe("/purchase/draft/local"));
    });
});

describe("a resend from the recovery panel that succeeds leaves for the list (P2-R2-F4)", () => {
    test("the detail failed to load, 'Kirim Ulang' deletes the draft: the page goes to the list, not back to 'Gagal memuat PO'", async () => {
        deleteDraft.mockRejectedValueOnce(lost());
        const { client, po, router } = renderPage([READ_LOCAL, DELETE_LOCAL]);
        await openDeleteDialog();
        fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Salah supplier" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus Draf" }));
        await screen.findByText("Status penyimpanan belum pasti");
        // A temporary failure of the detail read (not a 404): the panel stays.
        detail.mockRejectedValue(new ApiClientError(503, "Layanan sibuk", { success: false, code: "UNAVAILABLE" }));
        await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
        await screen.findByRole("button", { name: "Kirim Ulang" });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

        deleteDraft.mockResolvedValueOnce({ deleted_slug: po.slug, matched_version: po.version });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(router.state.location.pathname).toBe("/purchase/draft/local"));
        expect(screen.queryByText("Gagal memuat PO.")).toBeNull();
    });
});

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

    test("the deleted draft leaves no cached detail once the page unmounts", async () => {
        const { client, po, unmount } = await reachGone();
        expect(client.getQueryData(purchasePoKeys.detail(po.slug))).toBeDefined();
        unmount();
        expect(client.getQueryData(purchasePoKeys.detail(po.slug))).toBeUndefined();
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
        expect(await screen.findByRole("columnheader", { name: "Sumber" })).toBeDefined();
        expect(screen.getByText("FFO Januari 2027")).toBeDefined();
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
