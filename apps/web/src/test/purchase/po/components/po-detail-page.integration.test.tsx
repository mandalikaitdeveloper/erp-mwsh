/** @vitest-environment jsdom */
import { beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";
import { buildPurchaseOrder } from "../fixtures";

const detail = vi.fn();
const amend = vi.fn();
vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detail(...args),
    amendPurchaseOrder: (...args: unknown[]) => amend(...args),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(async (path: string) => path === "/master/exchange-rates"
        ? { id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: "2026-11-25T00:00:00Z", stale: false }
        : { items: [], total: 0, page: 1, take: 100, query: {} }),
}));

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const po = { ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }), category: "LOCAL" as const };

beforeEach(() => { detail.mockReset().mockResolvedValue(po); amend.mockReset(); });

function renderPage() {
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const purchase = createRoute({ getParentRoute: () => application, path: "/purchase/po/$slug/", component: PurchaseOrderDetailPage });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([purchase])]), history: createMemoryHistory({ initialEntries: [`/purchase/po/${po.slug}/`] }) });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read", "purchase:po:local:amend"], profile: { first_name: "A", last_name: null, photo: null } });
    const view = render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return { ...view, client, store, router };
}

test("checking data keeps the uncertain amend sheet open during a detail refresh", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
    fireEvent.change(screen.getByLabelText(/^Harga baru /), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    let resolveDetail: ((value: typeof po) => void) | undefined;
    detail.mockImplementationOnce(() => new Promise((resolve) => { resolveDetail = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    resolveDetail?.(po);
    await waitFor(() => expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined());
});

test("a confirmed first-send rejection is named correctly after access fails", async () => {
    let rejectAmend: ((error: Error) => void) | undefined;
    amend.mockImplementationOnce(() => new Promise((_, reject) => { rejectAmend = reject; }));
    const { client } = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
    fireEvent.change(screen.getByLabelText(/^Harga baru /), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(amend).toHaveBeenCalledTimes(1));
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await screen.findByText("Status penyimpanan PO belum pasti.")).toBeDefined();
    await act(async () => { rejectAmend?.(new ApiClientError(422, "Ditolak", { code: "VALIDATION_ERROR" })); });
    expect(await screen.findByText("Penyimpanan PO ditolak. Buka form untuk melihat alasannya.")).toBeDefined();
});

test("an earlier allowed access check does not mark a later denial as checked", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { client } = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
    fireEvent.change(screen.getByLabelText(/^Harga baru /), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    fireEvent.click(await screen.findByRole("button", { name: "Periksa Akses" }));
    expect(await screen.findByRole("button", { name: "Buka Form" })).toBeDefined();
    detail.mockResolvedValueOnce({ ...po, category: "FRAGRANCE" });
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await screen.findByRole("button", { name: "Periksa Akses" })).toBeDefined();
    expect(screen.queryByText("Akses Anda berubah. Muat ulang halaman untuk melihat PO ini.")).toBeNull();
});

test("a late save of another PO cannot close the current PO editor", async () => {
    let finishOld: ((value: typeof po) => void) | undefined;
    amend.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    const nextPo = { ...po, slug: "po-other" };
    detail.mockImplementation(async (slug: string) => slug === "po-other" ? nextPo : po);
    const { router } = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
    fireEvent.change(screen.getByLabelText(/^Harga baru /), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(amend).toHaveBeenCalledTimes(1));
    act(() => { router.history.push("/purchase/po/po-other/"); });
    await waitFor(() => expect(detail).toHaveBeenCalledWith("po-other"));
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    expect(await screen.findByLabelText("Catatan perubahan")).toBeDefined();
    await act(async () => { finishOld?.(po); });
    expect(screen.getByLabelText("Catatan perubahan")).toBeDefined();
});
