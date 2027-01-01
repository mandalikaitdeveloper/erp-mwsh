/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";
import { buildPurchaseOrder } from "../fixtures";
import { attachSignedPdf, stubObjectUrls } from "./signed-document-file";

const detail = vi.fn();
const amend = vi.fn();
const approve = vi.fn();
const submit = vi.fn();
const cancel = vi.fn();
vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detail(...args),
    cancelPurchaseOrder: (...args: unknown[]) => cancel(...args),
    amendPurchaseOrder: (...args: unknown[]) => amend(...args),
    approvePurchaseOrder: (...args: unknown[]) => approve(...args),
    submitPurchaseOrder: (...args: unknown[]) => submit(...args),
    getPurchaseSettings: async () => ({ po_approval_enabled: false }),
    getApprovalPolicy: async () => ({ po_approval_enabled: false, revision: "inherited:disabled" }),
    getPurchaseOrderApprovalPreview: async () => ({ version: 1, currency: "IDR", exchange_rate: 1, total_amount: 50, total_amount_idr: 50, supplier_payable_amount: 50, supplier_payable_amount_idr: 50, third_party_amount: 0, third_party_amount_idr: 0, stale: false, fetched_at: null }),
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

beforeEach(() => { detail.mockReset().mockResolvedValue(po); amend.mockReset(); approve.mockReset(); submit.mockReset(); cancel.mockReset(); stubObjectUrls(); });
afterEach(() => onlineManager.setOnline(true));

const ALL_PERMISSIONS = ["purchase:po:local:read", "purchase:po:local:amend", "purchase:po:local:approve", "purchase:po:local:order", "purchase:po:local:publish"];

function renderPage(permissions: string[] = ALL_PERMISSIONS) {
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const purchase = createRoute({ getParentRoute: () => application, path: "/purchase/po/$slug/", component: PurchaseOrderDetailPage });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([purchase])]), history: createMemoryHistory({ initialEntries: [`/purchase/po/${po.slug}/`] }) });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "A", last_name: null, photo: null } });
    const view = render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return { ...view, client, store, router };
}

async function openAndAmend() {
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Ubah harga" } });
    fireEvent.change(screen.getByLabelText(/^Harga baru /), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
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

test("a changed detail version does not change the uncertain amend snapshot", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
        .mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    renderPage();
    await openAndAmend();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockResolvedValueOnce({ ...po, version: po.version + 1 });
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(screen.getByText(new RegExp(`Versi ${po.version} ·`))).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect(await screen.findByText("Versi PO ini sudah berubah.")).toBeDefined();
    expect(amend.mock.calls[0]?.[1]).toEqual(amend.mock.calls[1]?.[1]);
    expect(screen.getByRole("button", { name: "Simpan Perubahan" })).toHaveProperty("disabled", true);
    detail.mockResolvedValue({ ...po, version: po.version + 1 });
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
    await waitFor(() => expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe(""));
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

test("a restored amend sheet closes when its in-flight attempt commits", async () => {
    let finishAmend: ((value: typeof po) => void) | undefined;
    amend.mockImplementationOnce(() => new Promise((resolve) => { finishAmend = resolve; }));
    const { client } = renderPage();
    await openAndAmend();
    await waitFor(() => expect(amend).toHaveBeenCalledTimes(1));
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await screen.findByText("Status penyimpanan PO belum pasti.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
    fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
    expect(await screen.findByRole("button", { name: "Memproses..." })).toHaveProperty("disabled", true);
    await act(async () => { finishAmend?.({ ...po, version: po.version + 1 }); });
    await waitFor(() => expect(screen.queryByLabelText("Catatan perubahan")).toBeNull());
    expect(amend).toHaveBeenCalledTimes(1);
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

test("a late save cannot close a newly opened editor of the same PO and kind", async () => {
    let finishOld: ((value: typeof po) => void) | undefined;
    amend.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }));
    detail.mockImplementation(async (slug: string) => ({ ...po, slug }));
    const { router } = renderPage();
    await openAndAmend();
    await waitFor(() => expect(amend).toHaveBeenCalledTimes(1));
    act(() => { router.history.push("/purchase/po/po-other/"); });
    await waitFor(() => expect(detail).toHaveBeenCalledWith("po-other"));
    act(() => { router.history.push(`/purchase/po/${po.slug}/`); });
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    fireEvent.change(await screen.findByLabelText("Catatan perubahan"), { target: { value: "Alasan baru" } });
    await act(async () => { finishOld?.(po); });
    expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe("Alasan baru");
});

test("a cached PO does not render the previous PO editor during navigation", async () => {
    const nextPo = { ...po, slug: "po-other", po_number: "POL20261202002" };
    const { router, client } = renderPage();
    client.setQueryData(purchasePoKeys.detail(nextPo.slug), nextPo);
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    expect(await screen.findByLabelText("Catatan perubahan")).toBeDefined();
    const seen: string[] = [];
    const observer = new MutationObserver((records) => {
        for (const record of records) {
            const element = record.target instanceof Element ? record.target : record.target.parentElement;
            const sheet = element?.closest('[data-slot="sheet-content"]');
            if (sheet?.textContent?.includes(nextPo.po_number)) seen.push(sheet.textContent);
            for (const node of record.addedNodes) {
                if (node instanceof Element && node.matches('[data-slot="sheet-content"]') && node.textContent?.includes(nextPo.po_number)) seen.push(node.textContent);
            }
        }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    act(() => { router.history.push(`/purchase/po/${nextPo.slug}/`); });
    await waitFor(() => expect(screen.queryByLabelText("Catatan perubahan")).toBeNull());
    observer.disconnect();
    expect(seen).toEqual([]);
});

test("a 403 refetch keeps an uncertain attempt without PO data and allows access retry", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { client } = renderPage();
    await openAndAmend();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await screen.findByText("Status penyimpanan PO belum pasti.")).toBeDefined();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    const calls = detail.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(calls + 1));
});

test("a client capability denial keeps the attempt and reports changed access after retry", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { client } = renderPage();
    await openAndAmend();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockResolvedValue({ ...po, category: "FRAGRANCE" });
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await screen.findByText("Status penyimpanan PO belum pasti.")).toBeDefined();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
    expect(await screen.findByText("Akses Anda berubah. Muat ulang halaman untuk melihat PO ini.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Muat Ulang Halaman" })).toBeDefined();
});

test("an uncertain amend can reopen after the PO becomes received", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { client } = renderPage();
    await openAndAmend();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    detail.mockResolvedValue({ ...po, status: "RECEIVED" });
    fireEvent.click(await screen.findByRole("button", { name: "Periksa Akses" }));
    fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect(screen.getByLabelText("Catatan perubahan").closest("fieldset")?.disabled).toBe(true);
});

test("a restored amend resets its reason after a stale-version reload", async () => {
    amend.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
        .mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    const { client } = renderPage();
    await openAndAmend();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    detail.mockResolvedValue({ ...po, version: po.version + 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Periksa Akses" }));
    fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
    fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
    await waitFor(() => expect((screen.getByLabelText("Catatan perubahan") as HTMLTextAreaElement).value).toBe(""));
});

test.each(["failed", "paused"] as const)("a saved amend reports a %s refresh without an error toast", async (mode) => {
    amend.mockImplementationOnce(async () => {
        if (mode === "paused") onlineManager.setOnline(false);
        else detail.mockRejectedValueOnce(new Error("Detail unavailable"));
        return { ...po, version: po.version + 1 };
    });
    const { client, store } = renderPage();
    const notify = vi.fn();
    const errors = vi.fn();
    const stopNotify = store.sub(notificationAtom, notify);
    const stopErrors = store.sub(errorAtom, errors);
    await openAndAmend();
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("PO disimpan."));
    expect(await screen.findByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    expect(screen.queryByLabelText("Catatan perubahan")).toBeNull();
    expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeDefined();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(errors).not.toHaveBeenCalled();
    expect(store.get(errorAtom).message).toBe("");
    if (mode === "failed") expect(detail).toHaveBeenCalledTimes(2);
    else await client.cancelQueries({ queryKey: purchasePoKeys.detail(po.slug) });
    onlineManager.setOnline(true);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(screen.queryByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeNull());
    stopNotify();
    stopErrors();
});

test("a saved-refresh warning does not return after leaving and revisiting the PO", async () => {
    amend.mockImplementationOnce(async () => {
        detail.mockRejectedValueOnce(new Error("Detail unavailable"));
        return po;
    });
    const { router } = renderPage();
    await openAndAmend();
    expect(await screen.findByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    detail.mockImplementation(async (slug: string) => ({ ...po, slug }));
    act(() => { router.history.push("/purchase/po/po-other/"); });
    await waitFor(() => expect(detail).toHaveBeenCalledWith("po-other"));
    act(() => { router.history.push(`/purchase/po/${po.slug}/`); });
    await screen.findByRole("button", { name: "Ubah PO" });
    expect(screen.queryByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeNull();
});

test.each(["approve", "submit"] as const)("the real page replays an uncertain %s with the same key", async (kind) => {
    const initial = kind === "approve"
        ? { ...po, status: "PENDING_APPROVAL" as const, viewer_can_decide: true }
        : { ...po, status: "DRAFT" as const, completeness_missing: [] };
    const published = { ...po, status: "ORDERED" as const, po_number: "POL20261201001" };
    detail.mockResolvedValue(initial);
    const command = kind === "approve" ? approve : submit;
    command.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockImplementationOnce(async () => {
        detail.mockResolvedValue(published);
        return published;
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: kind === "approve" ? "Setujui PO" : "Terbitkan PO" }));
    const confirm = await screen.findByRole("button", { name: kind === "approve" ? "Setujui" : "Terbitkan PO" });
    attachSignedPdf();
    await waitFor(() => expect(confirm).toHaveProperty("disabled", false));
    fireEvent.click(confirm);
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    expect(command.mock.calls[0]?.[1]).toEqual(command.mock.calls[1]?.[1]);
    expect(await screen.findByRole("heading", { name: "POL20261201001" })).toBeDefined();
});

// T17 (AC34, DS-M07): the cancel dialog runs on the page command slot.
const cancellable = { ...po, cancel_capacity: { "poi-rm-a": { room_qty: 10, allocations: {} } } };
const cancelledPo = {
    ...cancellable, status: "CANCELLED" as const, version: po.version + 1, cancelled_at: new Date("2026-12-25T00:00:00.000Z"), open_qty: 0, cancelled_qty: 10,
    items: (po.items ?? []).map((item) => ({ ...item, open_qty: 0, cancelled_qty: 10 })),
    cancel_capacity: { "poi-rm-a": { room_qty: 0, allocations: {} } },
};

async function openAndCancelAll() {
    fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Batalkan Sisa" }));
    fireEvent.change(await screen.findByLabelText("Catatan pembatalan"), { target: { value: "Tutup sisa" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajukan Pembatalan" }));
}

test("AC34: after a lost close, Kirim Ulang 409 keeps the dialog over a CANCELLED PO until it closes; then the summary shows", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
        .mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    renderPage();
    await openAndCancelAll();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockResolvedValue(cancelledPo);
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    // F2-R1-F1: the first GET of the 409 is applied at once; no click on "Muat Ulang Data".
    const dialog = await screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
    expect(await within(dialog).findByText("Dibatalkan 10 kg")).toBeDefined();
    expect(detail).toHaveBeenCalledTimes(2);
    expect(cancel.mock.calls[0]?.[1]).toEqual(cancel.mock.calls[1]?.[1]);
    expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
    expect(screen.queryByText("Cancelled At")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(await screen.findByText("Cancelled At")).toBeDefined();
});

test("AC34: a confirmed cancel whose refresh fails shows the toast, closes the dialog, and shows the page notice", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockImplementationOnce(async () => {
        detail.mockRejectedValueOnce(new Error("Detail unavailable"));
        return { ...cancellable, version: po.version + 1 };
    });
    const { store } = renderPage();
    await openAndCancelAll();
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan"));
    expect(await screen.findByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeDefined();
    expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull();
    expect(store.get(errorAtom).message).toBe("");
});

test("Buka Form reopens an uncertain cancel for a holder of the order permission without amend", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    const { client } = renderPage(["purchase:po:local:read", "purchase:po:local:order"]);
    await openAndCancelAll();
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
    detail.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    fireEvent.click(await screen.findByRole("button", { name: "Periksa Akses" }));
    const reopen = await screen.findByRole("button", { name: "Buka Form" });
    expect(reopen).toHaveProperty("disabled", false);
    fireEvent.click(reopen);
    expect(await screen.findByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    expect((screen.getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("Tutup sisa");
});

// F2-R1-F4 (FQ05, FQ07): the page-level cancel flows that the old dialog tests covered.
const partialPo = {
    ...cancellable, version: po.version + 1, open_qty: 4, cancelled_qty: 6,
    items: (po.items ?? []).map((item) => ({ ...item, open_qty: 4, cancelled_qty: 6 })),
    cancel_capacity: { "poi-rm-a": { room_qty: 4, allocations: {} } },
};

async function openCancelDialog() {
    fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Batalkan Sisa" }));
    return screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
}

test("a 409 shows the reload in the dialog, clears the note, and the next save sends the newest version", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" })).mockResolvedValueOnce(partialPo);
    renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    detail.mockResolvedValue(partialPo);
    await openAndCancelAll();
    const dialog = await screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
    expect(await within(dialog).findByText("Dibatalkan 6 kg")).toBeDefined();
    expect((within(dialog).getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("");
    fireEvent.change(within(dialog).getByLabelText("Catatan pembatalan"), { target: { value: "Data baru" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Batalkan sisa" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Ajukan Pembatalan" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(2));
    expect(cancel.mock.calls[1]?.[1]).toMatchObject({
        expected_version: po.version + 1,
        reason: "Data baru",
        cancellations: [{ item_slug: "poi-rm-a", cancel_qty: 4, allocation_cancellations: [], manual_cancel_qty: 0, cancel_unit: "LINE" }],
    });
});

test("an old reload answer that ends after the dialog closed and opened again does not touch the new dialog", async () => {
    let resolveOld!: (value: typeof partialPo) => void;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    detail.mockResolvedValue(cancellable);
    cancel.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    detail.mockReturnValueOnce(new Promise<typeof partialPo>((resolve) => { resolveOld = resolve; }));
    await openAndCancelAll();
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    const first = await screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
    fireEvent.click(within(first).getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull());
    const second = await openCancelDialog();
    fireEvent.change(within(second).getByLabelText("Catatan pembatalan"), { target: { value: "Baru" } });
    await act(async () => { resolveOld(partialPo); await Promise.resolve(); });
    expect((within(second).getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("Baru");
    expect(within(second).getByText("Open 10 kg")).toBeDefined();
    expect(within(second).queryByText("Dibatalkan 6 kg")).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
});

// F2-R2-F1 (BR11, AC23, AC34): a failed GET after a 409 keeps the dialog and its sent rows; "Muat Ulang Data" retries.
test.each(["first send", "resend"] as const)("a 409 on the %s with a failed reload keeps the dialog, and Muat Ulang Data shows the result", async (stage) => {
    detail.mockResolvedValue(cancellable);
    if (stage === "resend") cancel.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
    cancel.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    const { client } = renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    if (stage === "first send") {
        detail.mockResolvedValue(cancelledPo);
        detail.mockRejectedValueOnce(new Error("offline"));
        await openAndCancelAll();
    } else {
        await openAndCancelAll();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        detail.mockResolvedValue(cancelledPo);
        detail.mockRejectedValueOnce(new Error("offline"));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    }
    expect(await screen.findByText("Versi PO ini sudah berubah.")).toBeDefined();
    const dialog = screen.getByRole("dialog", { name: "Batalkan Sisa PO" });
    // R3-F2: the notice shows while the first GET still runs. Wait until the detail query is in the error state and the button is on.
    await waitFor(() => expect(client.getQueryState(purchasePoKeys.detail(po.slug))?.status).toBe("error"));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Muat Ulang Data" })).toHaveProperty("disabled", false));
    expect(screen.getByRole("dialog", { name: "Batalkan Sisa PO" })).toBe(dialog);
    expect(screen.queryByText("Gagal memuat PO.")).toBeNull();
    expect(within(dialog).getByText("Open 10 kg")).toBeDefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Muat Ulang Data" }));
    expect(await within(dialog).findByText("Dibatalkan 10 kg")).toBeDefined();
    expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
});

test("a 409 whose reload is refused (403) still leaves the dialog: the access-loss handling stays", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
    renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    detail.mockRejectedValue(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
    await openAndCancelAll();
    // The page takes the dialog away and asks for an access check instead (the attempt stays in the slot).
    expect(await screen.findByRole("button", { name: "Periksa Akses" })).toBeDefined();
    expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull();
});

// R4-F1 (BR13, BR11): a successful "Coba lagi" applies the newest PO to the dialog: its bounds and its payload version.
test("Coba lagi applies the newest detail: the bound drops from 10 kg to 4 kg and the save carries the new version", async () => {
    detail.mockResolvedValue(cancellable);
    cancel.mockResolvedValueOnce(partialPo);
    const { client } = renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    const dialog = await openCancelDialog();
    expect(within(dialog).getByText("Bisa dibatalkan 10 kg")).toBeDefined();
    detail.mockRejectedValueOnce(new Error("500"));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    detail.mockResolvedValue(partialPo);
    fireEvent.click(await within(dialog).findByRole("button", { name: "Coba lagi" }));
    expect(await within(dialog).findByText("Open 4 kg")).toBeDefined();
    expect(within(dialog).getByText("Bisa dibatalkan 4 kg")).toBeDefined();
    expect(within(dialog).queryByText("Gagal memuat PO.")).toBeNull();
    // The typed value is checked against the new bound (4 kg), not the old one (10 kg).
    fireEvent.change(within(dialog).getByLabelText("Catatan pembatalan"), { target: { value: "Data baru" } });
    fireEvent.change(within(dialog).getByLabelText("Manual"), { target: { value: "5" } });
    expect(within(dialog).getByText("Qty pembatalan melebihi sisa yang bisa dibatalkan (4 kg)")).toBeDefined();
    fireEvent.change(within(dialog).getByLabelText("Manual"), { target: { value: "4" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Ajukan Pembatalan" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(cancel.mock.calls[0]?.[1]).toMatchObject({ expected_version: po.version + 1, cancellations: [{ item_slug: "poi-rm-a", cancel_qty: 4 }] });
});

// R3-F1 (FU04): a failed background read while the dialog has no recovery message of its own shows the failure and a retry.
test("a failed background read with the cancel dialog open shows the load failure in the dialog, and Coba lagi clears it", async () => {
    detail.mockResolvedValue(cancellable);
    const { client } = renderPage();
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    const dialog = await openCancelDialog();
    expect(within(dialog).queryByText("Gagal memuat PO.")).toBeNull();
    detail.mockRejectedValueOnce(new Error("500"));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(po.slug) }); });
    expect(await within(dialog).findByText("Gagal memuat PO.")).toBeDefined();
    expect(within(dialog).getByText("Open 10 kg")).toBeDefined();
    expect(screen.getByRole("dialog", { name: "Batalkan Sisa PO" })).toBe(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Coba lagi" }));
    await waitFor(() => expect(within(dialog).queryByText("Gagal memuat PO.")).toBeNull());
    expect(within(dialog).getByText("Open 10 kg")).toBeDefined();
});

// po-date-lock BR6 (AC11, AC12): `Tanggal Dibuat` is the Asia/Jakarta date and time of `created_at`, right after `Tanggal PO`.
const documentFacts = async () => {
    const group = await screen.findByRole("group", { name: "Dokumen" });
    return [...group.querySelectorAll("dt")].map((term) => [term.textContent, term.nextElementSibling?.textContent]);
};

test("shows Tanggal Dibuat with the Asia/Jakarta time right after Tanggal PO (AC11)", async () => {
    detail.mockResolvedValue({ ...po, status: "DRAFT", po_date: new Date("2027-01-05T00:00:00.000Z"), created_at: new Date("2027-01-05T03:15:00.000Z") });
    renderPage();

    const facts = await documentFacts();
    expect(facts.slice(0, 3).map(([label]) => label)).toEqual(["Supplier", "Tanggal PO", "Tanggal Dibuat"]);
    expect(facts[1]?.[1]).toBe("5 Jan 2027");
    expect(facts[2]?.[1]).toBe("5 Jan 2027, 10.15");
});

test("shows the PO date and the creation date apart on an ORDERED PO (AC12)", async () => {
    detail.mockResolvedValue({ ...po, po_date: new Date("2026-12-20T00:00:00.000Z"), created_at: new Date("2026-12-28T02:00:00.000Z") });
    renderPage();

    const facts = Object.fromEntries(await documentFacts());
    expect(facts["Tanggal PO"]).toBe("20 Des 2026");
    expect(facts["Tanggal Dibuat"]).toBe("28 Des 2026, 09.00");
});

// The phone layout hides both date facts behind "lainnya" (ui.md); the class carries that rule.
test("Tanggal Dibuat follows the Tanggal PO visibility", async () => {
    renderPage();

    await documentFacts();
    const fact = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement!;
    expect(fact("Tanggal Dibuat").className).toBe(fact("Tanggal PO").className);
});
