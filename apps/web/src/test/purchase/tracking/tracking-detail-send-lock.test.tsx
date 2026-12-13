// @vitest-environment jsdom
// The page owns the shipment command from the moment its send starts (H3). These tests run the real outcome hook, the
// real sheet and the real read hooks, and fake only the service layer, so a terminal read can interrupt a running send.
import { describe, test, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";
import { act, screen, fireEvent, waitFor, within, render as baseRender } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import {
    ResponsePurchaseTrackingChangeListSchema,
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingShipmentListSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { beginActAsAtom } from "@/features/auth/auth.store";
import { errorAtom, notificationAtom } from "@/shared/store";
import { detail, production, shipment, trackingItem } from "./fixtures";
import { PERMISSIONS } from "@/shared/permissions";
import { WRITER_PERMISSIONS, signInWith, testUser } from "./render-with-store";

const QC_WRITER_PERMISSIONS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];

const detailMock = vi.fn();
const shipmentsMock = vi.fn();
const shipmentMock = vi.fn();
const changesMock = vi.fn();
const createShipmentMock = vi.fn();
const updateShipmentMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: vi.fn(),
    detail: (...args: unknown[]) => detailMock(...args),
    shipments: (...args: unknown[]) => shipmentsMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    changes: (...args: unknown[]) => changesMock(...args),
    qcWarehouses: vi.fn(),
    setProduction: vi.fn(),
    createShipment: (...args: unknown[]) => createShipmentMock(...args),
    updateShipment: (...args: unknown[]) => updateShipmentMock(...args),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href="#" data-to={to}>{children}</a>,
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/features/qc/incoming/use.incoming", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/qc/incoming/use.incoming")>()),
    ...(await import("./incoming-hooks.stub")),
}));

import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";

const LIST_SEARCH = { tab: "production" } as const;
const PENDING_ALERT = "Status penyimpanan pengiriman belum pasti.";
// BR37, BR38: Kirim shows on a finished item with shippable quantity.
const finishedItem = () => trackingItem({ production: production({ actual_finish_date: "2026-11-10T00:00:00.000Z" }) });
const parsedDetail = (slug = "po-a") => ResponsePurchaseTrackingDetailSchema.parse(detail({ slug, items: [finishedItem()] }));
const emptyShipments = () => ResponsePurchaseTrackingShipmentListSchema.parse({ items: [], total: 0, page: 1, take: 10 });
const emptyChanges = () => ResponsePurchaseTrackingChangeListSchema.parse({ items: [], total: 0, page: 1, take: 25 });
const SAVED = { slug: "ship-new" };

type Deferred = { promise: Promise<unknown>; resolve: (value: unknown) => void; reject: (error: unknown) => void };
const deferred = (): Deferred => {
    let resolve: Deferred["resolve"] = () => undefined;
    let reject: Deferred["reject"] = () => undefined;
    const promise = new Promise<unknown>((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
};

let store: ReturnType<typeof signInWith>;
let queryClient: QueryClient;

beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
    for (const mock of [detailMock, shipmentsMock, shipmentMock, changesMock, createShipmentMock, updateShipmentMock]) mock.mockReset();
    detailMock.mockImplementation(async (slug: string) => parsedDetail(slug));
    shipmentsMock.mockImplementation(async () => emptyShipments());
    changesMock.mockImplementation(async () => emptyChanges());
    // BR36: a shipment is saved with a document, so the account holds the QC create keys.
    store = signInWith(QC_WRITER_PERMISSIONS);
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => vi.restoreAllMocks());

// The route renders one page per PO: `key={poSlug}` (app/(application)/purchase/tracking/$poSlug/index.tsx).
const page = (poSlug: string) => <TrackingDetail view="delivery" key={poSlug} poSlug={poSlug} listSearch={LIST_SEARCH} />;

function renderDetail(poSlug = "po-a") {
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><Provider store={store}>{children}</Provider></QueryClientProvider>;
    return baseRender(page(poSlug), { wrapper: Wrapper });
}

const detailKey = (poSlug = "po-a") => purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), poSlug);
const refetchDetail = (poSlug = "po-a") => act(async () => { await queryClient.refetchQueries({ queryKey: detailKey(poSlug), exact: true }).catch(() => undefined); });
const keyOf = (call: number) => (createShipmentMock.mock.calls[call]?.[1] as { payload: { idempotency_key: string } }).payload.idempotency_key;

/** BR36: a new shipment is saved with a document and a destination warehouse. */
function attachDocumentAndDestination() {
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(["x"], "sj.pdf", { type: "application/pdf" })] } });
    fireEvent.click(screen.getByRole("combobox", { name: /Gudang tujuan/ }));
    fireEvent.click(screen.getByRole("option", { name: "Gudang RM A" }));
}

/** BR36: a saved shipment holds a document and a destination, so an edit of these tests needs neither again. */
const savedShipmentWithDocument = () => shipment({
    documents: [{ slug: "att-1", file_name: "sj-0123.pdf", document_type: "SURAT_JALAN", size: 2048, url: "https://files.test/sj-0123.pdf" }],
    destination: { slug: "gudang-rm-a", name: "Gudang RM A" },
});

/** Opens the sheet, fills one quantity and saves: the create request stays in flight until the test settles it. */
async function startSave(post: Deferred) {
    createShipmentMock.mockImplementationOnce(() => post.promise);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Bahan A" }));
    await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
    fireEvent.change(screen.getByLabelText("Kuantitas Bahan A"), { target: { value: "5" } });
    attachDocumentAndDestination();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(1));
}

/** A terminal read while the request runs, and the access coming back before the request settles. */
async function terminalReadAndBack(poSlug = "po-a") {
    detailMock.mockImplementation(async () => { throw new ApiClientError(403, "Ditolak"); });
    await refetchDetail(poSlug);
    await screen.findByText("PO tidak ditemukan atau Anda tidak memiliki akses");
    expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull();
    const pending = screen.getAllByRole("alert").find((alert) => alert.textContent?.includes(PENDING_ALERT));
    expect(pending).toBeTruthy();
    detailMock.mockImplementation(async (slug: string) => parsedDetail(slug));
    fireEvent.click(within(pending as HTMLElement).getByRole("button", { name: "Periksa Akses" }));
    await screen.findByRole("heading", { level: 1 });
}

const toasts = () => {
    const spy = vi.fn();
    store.sub(notificationAtom, () => spy(store.get(notificationAtom)));
    return spy;
};

describe("H3: a send that is still running is held by the page", () => {
    test("a terminal read, then access back before the POST settles: no second add, no second POST; a lost answer is resent with the same key and payload", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        const key = keyOf(0);
        const body = createShipmentMock.mock.calls[0]?.[1];

        await terminalReadAndBack();

        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes(PENDING_ALERT))).toBe(true);
        expect(createShipmentMock).toHaveBeenCalledTimes(1);

        // The answer of the first request is lost: the attempt turns uncertain on the page, with the sheet long gone.
        await act(async () => { post.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await post.promise.catch(() => undefined); });
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        createShipmentMock.mockResolvedValueOnce(SAVED);
        const toastSpy = toasts();
        fireEvent.click(within(sheet).getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(key);
        expect(createShipmentMock.mock.calls[1]?.[1]).toEqual(body);
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
        expect(toastSpy.mock.calls).toEqual([[{ title: "PO Tracking", message: "Pengiriman disimpan." }]]);
        expect(store.get(errorAtom).message).toBe("");
        await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });

    test("the POST succeeds after the sheet is gone: the lock clears and one success toast shows", async () => {
        const post = deferred();
        const toastSpy = toasts();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();

        await act(async () => { post.resolve(SAVED); await post.promise; });

        await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
        expect(createShipmentMock).toHaveBeenCalledTimes(1);
        expect(toastSpy.mock.calls).toEqual([[{ title: "PO Tracking", message: "Pengiriman disimpan." }]]);
        expect(store.get(errorAtom).message).toBe("");
    });

    test("Buka Form while the POST runs opens the sheet saving: no Kirim Ulang, no way to discard; it closes when the POST succeeds", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();

        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(within(sheet).getByRole("button", { name: /Menyimpan/ }).hasAttribute("disabled")).toBe(true);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();
        expect(screen.getByRole("dialog", { name: /Tambah Pengiriman/ })).toBeTruthy();
        expect(createShipmentMock).toHaveBeenCalledTimes(1);

        await act(async () => { post.resolve(SAVED); await post.promise; });

        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
        await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy());
    });

    test("a resend that is running cannot be discarded, also from a sheet that was reopened", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await act(async () => { post.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await post.promise.catch(() => undefined); });
        const uncertain = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        const replay = deferred();
        createShipmentMock.mockImplementationOnce(() => replay.promise);
        fireEvent.click(within(uncertain).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));

        // The running resend refuses a close of its own sheet.
        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();

        await terminalReadAndBack();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const reopened = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(reopened).getByRole("button", { name: /Menyimpan/ }).hasAttribute("disabled")).toBe(true);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();
        expect(createShipmentMock).toHaveBeenCalledTimes(2);
        expect(keyOf(1)).toBe(keyOf(0));

        await act(async () => { replay.resolve(SAVED); await replay.promise; });
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });

    const VALIDATION_422 = () => new ApiClientError(422, "Data tidak valid", {
        success: false,
        code: "VALIDATION_ERROR",
        details: [
            { path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa" },
            { path: ["reference"], message: "Referensi terlalu panjang" },
        ],
    });

    test("R4-M2: Buka Form while the first POST runs; its 422 reaches the restored sheet's fields and keeps the draft", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });

        await act(async () => { post.reject(VALIDATION_422()); await post.promise.catch(() => undefined); });

        expect(await within(sheet).findByText("Kuantitas melebihi sisa")).toBeTruthy();
        expect(within(sheet).getByText("Referensi terlalu panjang")).toBeTruthy();
        // The draft is intact and editable; the failure was shown once and the slot is free for a corrected save.
        expect((within(sheet).getByLabelText("Kuantitas Bahan A") as HTMLInputElement).value).toBe("5");
        expect((within(sheet).getByLabelText("Kuantitas Bahan A").closest("fieldset") as HTMLFieldSetElement).disabled).toBe(false);
        expect(within(sheet).getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        createShipmentMock.mockResolvedValueOnce(SAVED);
        fireEvent.change(within(sheet).getByLabelText("Kuantitas Bahan A"), { target: { value: "4" } });
        fireEvent.click(within(sheet).getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));
        expect(createShipmentMock.mock.calls[1]?.[0]).toBe("po-a");
    });

    const REJECTED_ALERT = "Penyimpanan pengiriman ditolak. Buka form untuk melihat alasannya.";
    const GENERIC_REJECTED_ALERT = "Penyimpanan pengiriman ditolak. Alasannya tidak dapat ditampilkan karena data pengiriman belum dapat dimuat.";

    test("R5-M2: after the restored sheet showed a first-send failure, an identical retry reuses the first key; a changed payload gets a new one", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        const firstKey = keyOf(0);
        await terminalReadAndBack();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        await act(async () => { post.reject(VALIDATION_422()); await post.promise.catch(() => undefined); });
        expect(await within(sheet).findByText("Kuantitas melebihi sisa")).toBeTruthy();

        // The identical payload: the server did not commit the first send, so the same key is sent again (BR11).
        createShipmentMock.mockRejectedValueOnce(VALIDATION_422());
        fireEvent.click(within(sheet).getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(firstKey);
        expect(createShipmentMock.mock.calls[1]?.[1]).toEqual(createShipmentMock.mock.calls[0]?.[1]);
        await waitFor(() => expect(screen.queryByRole("button", { name: "Buka Form" })).toBeNull());
        await waitFor(() => expect((within(sheet).getByLabelText("Kuantitas Bahan A").closest("fieldset") as HTMLFieldSetElement).disabled).toBe(false));

        // A changed payload is another command: a new key.
        createShipmentMock.mockResolvedValueOnce(SAVED);
        fireEvent.change(within(sheet).getByLabelText("Kuantitas Bahan A"), { target: { value: "4" } });
        fireEvent.click(within(sheet).getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(3));
        expect(keyOf(2)).not.toBe(firstKey);
    });

    test("R5-M3: a 422 with field details reaches a sheet that is read-only: Buka Form shows the reason, then the slot is free", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        // The PO turns read-only while the POST runs: the sheet leaves and comes back without form fields.
        detailMock.mockImplementation(async () => { throw new ApiClientError(403, "Ditolak"); });
        await refetchDetail();
        await screen.findByText("PO tidak ditemukan atau Anda tidak memiliki akses");
        detailMock.mockImplementation(async (slug: string) => ResponsePurchaseTrackingDetailSchema.parse(detail({ slug, capabilities: { mode: "READ_ONLY", can_write: false } })));
        fireEvent.click(within(screen.getAllByRole("alert").find((alert) => alert.textContent?.includes(PENDING_ALERT)) as HTMLElement).getByRole("button", { name: "Periksa Akses" }));
        await screen.findByRole("heading", { level: 1 });

        await act(async () => { post.reject(new ApiClientError(422, "Data tidak valid", { success: false, code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "quantity"], message: "Kuantitas melebihi sisa" }] })); await post.promise.catch(() => undefined); });
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));

        const sheet = await screen.findByRole("dialog", { name: /Lihat Pengiriman/ });
        expect(await within(sheet).findByText("Kuantitas melebihi sisa")).toBeTruthy();
        expect(within(sheet).queryByRole("button", { name: "Simpan" })).toBeNull();
        // The reason was shown, so the slot is free: closing the sheet leaves no notice and no lock note.
        fireEvent.click(within(sheet).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.queryByText(REJECTED_ALERT)).toBeNull();
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });

    test("R5-M4: a shipment read that fails with 404 while the detail is fine: the confirmed rejection is shown with a close action, and the page is free after it", async () => {
        shipmentsMock.mockImplementation(async () => ResponsePurchaseTrackingShipmentListSchema.parse({ items: [shipment()], total: 1, page: 1, take: 10 }));
        shipmentMock.mockImplementation(async () => ResponsePurchaseTrackingShipmentSchema.parse(savedShipmentWithDocument()));
        const post = deferred();
        renderDetail();
        updateShipmentMock.mockImplementationOnce(() => post.promise);
        fireEvent.click(await screen.findByRole("button", { name: "Ubah pengiriman BL-001" }));
        const editor = await screen.findByRole("dialog", { name: /Ubah Pengiriman/ });
        fireEvent.change(within(editor).getByLabelText("Referensi"), { target: { value: "BL-999" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(updateShipmentMock).toHaveBeenCalledTimes(1));

        // The shipment read answers 404 while the PATCH runs: the sheet gives way to the load error.
        shipmentMock.mockImplementation(async () => { throw new ApiClientError(404, "Tidak ditemukan"); });
        await act(async () => { await queryClient.refetchQueries({ queryKey: purchaseTrackingKeys.shipment(trackingAuthScopeFromStore(store), "po-a", "ship-a"), exact: true }).catch(() => undefined); });
        await screen.findByText("Pengiriman tidak ditemukan atau akses dicabut");
        expect(screen.queryByRole("dialog", { name: /Ubah Pengiriman/ })).toBeNull();

        // The PATCH is rejected for sure. The load error also shows that, with an action that frees the slot.
        await act(async () => { post.reject(new ApiClientError(422, "Data tidak valid", { success: false, code: "VALIDATION_ERROR" })); await post.promise.catch(() => undefined); });
        const notice = (await screen.findByText(GENERIC_REJECTED_ALERT)).closest("[role=alert]") as HTMLElement;
        expect(screen.getByText("Pengiriman tidak ditemukan atau akses dicabut")).toBeTruthy();
        fireEvent.click(within(notice).getByRole("button", { name: "Tutup" }));

        await waitFor(() => expect(screen.queryByText("Pengiriman tidak ditemukan atau akses dicabut")).toBeNull());
        expect(screen.queryByText(GENERIC_REJECTED_ALERT)).toBeNull();
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
        expect(await screen.findByRole("button", { name: "Kirim Bahan A" })).toBeTruthy();
        expect(updateShipmentMock).toHaveBeenCalledTimes(1);
    });


    test("a confirmed first-send failure that no sheet has shown shows the rejected text on the page, not the uncertain one", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        // While the POST runs the page still says the status is not certain.
        expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes(PENDING_ALERT))).toBe(true);

        await act(async () => { post.reject(VALIDATION_422()); await post.promise.catch(() => undefined); });

        const alert = await screen.findByText(REJECTED_ALERT);
        expect(within(alert.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Buka Form" })).toBeTruthy();
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });

    test("a confirmed first-send failure that no sheet has shown shows the rejected text on the denial screen, with Periksa Akses", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        await act(async () => { post.reject(VALIDATION_422()); await post.promise.catch(() => undefined); });
        await screen.findByText(REJECTED_ALERT);

        // A new terminal read hides the PO again; the failure is still held.
        detailMock.mockImplementation(async () => { throw new ApiClientError(403, "Ditolak"); });
        await refetchDetail();

        await screen.findByText("PO tidak ditemukan atau Anda tidak memiliki akses");
        const alert = screen.getByText(REJECTED_ALERT).closest("[role=alert]") as HTMLElement;
        expect(within(alert).getByRole("button", { name: "Periksa Akses" })).toBeTruthy();
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
        expect(screen.queryByText("PO-202611-0001")).toBeNull();
    });

    test("R4-M2: a 422 of the first POST while no sheet is open waits in the slot; Buka Form shows it, then the slot is free", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        await act(async () => { post.reject(VALIDATION_422()); await post.promise.catch(() => undefined); });

        // The page keeps the lock: no add action, and the failure is shown by the sheet that opens next.
        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(await within(sheet).findByText("Kuantitas melebihi sisa")).toBeTruthy();
        expect((within(sheet).getByLabelText("Kuantitas Bahan A") as HTMLInputElement).value).toBe("5");
        fireEvent.click(within(sheet).getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Buang perubahan" }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Bahan A" })).toBeTruthy());
        expect(createShipmentMock).toHaveBeenCalledTimes(1);
    });
});

describe("R3: one command slot per PO page, compare-and-set by key", () => {
    test("PO A save in flight, navigate to PO B, save B: A settling first leaves B locked, with one POST for B (R3-H1)", async () => {
        const postA = deferred();
        const view = renderDetail("po-a");
        await startSave(postA);

        // The route renders a new page for PO B; the page of PO A is gone while its POST still runs.
        view.rerender(page("po-b"));
        const postB = deferred();
        createShipmentMock.mockImplementationOnce(() => postB.promise);
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Bahan A" }));
        await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        fireEvent.change(screen.getByLabelText("Kuantitas Bahan A"), { target: { value: "7" } });
        attachDocumentAndDestination();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));
        const keyB = keyOf(1);
        expect(createShipmentMock.mock.calls[1]?.[0]).toBe("po-b");

        // PO A settles first. PO B keeps its lock; its sheet is taken away by a terminal read.
        await act(async () => { postA.resolve(SAVED); await postA.promise; });
        await terminalReadAndBack("po-b");

        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes(PENDING_ALERT))).toBe(true);
        expect(createShipmentMock).toHaveBeenCalledTimes(2);

        // B's own answer is lost: the attempt is B's, with B's key, and a resend sends B again, not A.
        await act(async () => { postB.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await postB.promise.catch(() => undefined); });
        createShipmentMock.mockResolvedValueOnce(SAVED);
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(3));
        expect(createShipmentMock.mock.calls[2]?.[0]).toBe("po-b");
        expect(keyOf(2)).toBe(keyB);
    });

    test("an act-as session ends during save A, then save B: the identity error of A leaves B untouched (R3-H1)", async () => {
        const postA = deferred();
        renderDetail();
        await startSave(postA);

        // The session changes while A runs: the page drops A and its sheet. The new session starts its own save B.
        act(() => store.set(beginActAsAtom, {
            user: testUser(QC_WRITER_PERMISSIONS, { id: "target" }),
            token: "act-as-token",
            session: {
                target: { id: "123e4567-e89b-12d3-a456-426614174000", email: "target@test.local", name: "Target" },
                started_at: new Date("2026-11-25T00:00:00Z"),
                expires_at: new Date("2026-11-25T01:00:00Z"),
            },
        }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull());
        const postB = deferred();
        createShipmentMock.mockImplementationOnce(() => postB.promise);
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Bahan A" }));
        await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        fireEvent.change(screen.getByLabelText("Kuantitas Bahan A"), { target: { value: "7" } });
        attachDocumentAndDestination();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));

        // The answer of A arrives late and is refused for its identity. It must not release B.
        await act(async () => { postA.reject(new ApiOutcomeUnknownError("identity", new Error("session changed"))); await postA.promise.catch(() => undefined); });
        await terminalReadAndBack();

        expect(screen.queryByRole("button", { name: "Kirim Bahan A" })).toBeNull();
        expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes(PENDING_ALERT))).toBe(true);
        expect(createShipmentMock).toHaveBeenCalledTimes(2);
    });
});

describe("R3: a resend result reaches the sheet that is mounted now", () => {
    /** Save a new shipment, lose the answer, start the resend (held), then lose the sheet to a terminal read and reopen it. */
    async function reopenOnRunningResend() {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await act(async () => { post.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await post.promise.catch(() => undefined); });
        const uncertain = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        const replay = deferred();
        createShipmentMock.mockImplementationOnce(() => replay.promise);
        fireEvent.click(within(uncertain).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(2));
        await terminalReadAndBack();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        const reopened = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(reopened).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        return { replay, reopened };
    }

    test("a 403 of the running resend removes Kirim Ulang from the reopened sheet (R3-M1)", async () => {
        const { replay } = await reopenOnRunningResend();

        await act(async () => { replay.reject(new ApiClientError(403, "Ditolak", { success: false, code: "FORBIDDEN" })); await replay.promise.catch(() => undefined); });

        const sheet = screen.getByRole("dialog", { name: /Tambah Pengiriman/ });
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(within(sheet).getByText("PO tidak ditemukan atau Anda tidak memiliki akses")).toBeTruthy();
        expect(within(sheet).getByRole("button", { name: "Periksa Data" })).toBeTruthy();
        expect(createShipmentMock).toHaveBeenCalledTimes(2);
    });

    test("a listed post-replay code of the running resend unlocks the reopened form with its draft and the failure (R3-M1)", async () => {
        const { replay } = await reopenOnRunningResend();

        await act(async () => { replay.reject(new ApiClientError(409, "PO sudah tidak dapat diubah", { success: false, code: "PO_NOT_EDITABLE" })); await replay.promise.catch(() => undefined); });

        const sheet = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
        // No silent close, no lost draft: the form is open and editable, with the quantity the user entered.
        expect(within(sheet).getByText("PO sudah tidak dapat diubah")).toBeTruthy();
        expect((within(sheet).getByLabelText("Kuantitas Bahan A") as HTMLInputElement).value).toBe("5");
        expect((within(sheet).getByLabelText("Kuantitas Bahan A").closest("fieldset") as HTMLFieldSetElement).disabled).toBe(false);
        expect(within(sheet).getByRole("button", { name: "Simpan" })).toBeTruthy();
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        // The command is over: the page no longer holds it.
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(screen.queryByText("Buang perubahan?")).toBeTruthy());
    });

    test("REASON_REQUIRED of a running update resend unlocks the reopened edit with the draft and the message (R3-M1)", async () => {
        shipmentsMock.mockImplementation(async () => ResponsePurchaseTrackingShipmentListSchema.parse({ items: [shipment()], total: 1, page: 1, take: 10 }));
        shipmentMock.mockImplementation(async () => ResponsePurchaseTrackingShipmentSchema.parse(savedShipmentWithDocument()));
        const post = deferred();
        renderDetail();
        updateShipmentMock.mockImplementationOnce(() => post.promise);
        fireEvent.click(await screen.findByRole("button", { name: "Ubah pengiriman BL-001" }));
        const editor = await screen.findByRole("dialog", { name: /Ubah Pengiriman/ });
        fireEvent.change(within(editor).getByLabelText("Referensi"), { target: { value: "BL-999" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(updateShipmentMock).toHaveBeenCalledTimes(1));
        await act(async () => { post.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await post.promise.catch(() => undefined); });
        const replay = deferred();
        updateShipmentMock.mockImplementationOnce(() => replay.promise);
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(updateShipmentMock).toHaveBeenCalledTimes(2));
        await terminalReadAndBack();
        fireEvent.click(await screen.findByRole("button", { name: "Buka Form" }));
        await screen.findByRole("dialog", { name: /Ubah Pengiriman/ });

        await act(async () => { replay.reject(new ApiClientError(422, "Catatan koreksi wajib diisi", { success: false, code: "REASON_REQUIRED" })); await replay.promise.catch(() => undefined); });

        const sheet = screen.getByRole("dialog", { name: /Ubah Pengiriman/ });
        expect(within(sheet).getByText("Catatan koreksi wajib diisi")).toBeTruthy();
        expect((within(sheet).getByLabelText("Referensi") as HTMLInputElement).value).toBe("BL-999");
        expect((within(sheet).getByLabelText("Referensi").closest("fieldset") as HTMLFieldSetElement).disabled).toBe(false);
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        // L1: the unlocked draft is dirty against the saved shipment, so Batal asks before it drops the edits.
        fireEvent.click(within(sheet).getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Buang perubahan?")).toBeTruthy();
    });

    test("R4-M5: a PO_NOT_EDITABLE rejection stays visible when the PO became read-only meanwhile", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await act(async () => { post.reject(new ApiOutcomeUnknownError("network", new TypeError("offline"))); await post.promise.catch(() => undefined); });
        const uncertain = await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });

        // The PO is cancelled meanwhile; Periksa Data brings the read-only capabilities. The resend is still offered.
        detailMock.mockImplementation(async (slug: string) => ResponsePurchaseTrackingDetailSchema.parse(detail({ slug, capabilities: { mode: "READ_ONLY", can_write: false } })));
        fireEvent.click(within(uncertain).getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(detailMock.mock.calls.length).toBeGreaterThanOrEqual(2));
        createShipmentMock.mockRejectedValueOnce(new ApiClientError(409, "PO sudah tidak dapat diubah", { success: false, code: "PO_NOT_EDITABLE" }));
        fireEvent.click(await within(screen.getByRole("dialog")).findByRole("button", { name: "Kirim Ulang" }));

        const sheet = await screen.findByRole("dialog", { name: /Lihat Pengiriman/ });
        expect(await within(sheet).findByText("PO sudah tidak dapat diubah")).toBeTruthy();
        expect(within(sheet).queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(within(sheet).queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    });
});
