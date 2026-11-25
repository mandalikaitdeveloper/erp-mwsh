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
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { detail } from "./fixtures";
import { WRITER_PERMISSIONS, signInWith } from "./render-with-store";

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

import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";

const LIST_SEARCH = { tab: "active", page: 1, take: 25 } as const;
const PENDING_ALERT = "Status penyimpanan pengiriman belum pasti.";
const parsedDetail = () => ResponsePurchaseTrackingDetailSchema.parse(detail());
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
    detailMock.mockImplementation(async () => parsedDetail());
    shipmentsMock.mockImplementation(async () => emptyShipments());
    changesMock.mockImplementation(async () => emptyChanges());
    store = signInWith(WRITER_PERMISSIONS);
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => vi.restoreAllMocks());

function renderDetail() {
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><Provider store={store}>{children}</Provider></QueryClientProvider>;
    return baseRender(<TrackingDetail poSlug="po-a" listSearch={LIST_SEARCH} />, { wrapper: Wrapper });
}

const detailKey = () => purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), "po-a");
const refetchDetail = () => act(async () => { await queryClient.refetchQueries({ queryKey: detailKey(), exact: true }).catch(() => undefined); });
const keyOf = (call: number) => (createShipmentMock.mock.calls[call]?.[1] as { idempotency_key: string }).idempotency_key;

/** Opens the sheet, fills one quantity and saves: the create request stays in flight until the test settles it. */
async function startSave(post: Deferred) {
    createShipmentMock.mockImplementationOnce(() => post.promise);
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah Pengiriman" }));
    await screen.findByRole("dialog", { name: /Tambah Pengiriman/ });
    fireEvent.change(screen.getByLabelText("Kuantitas Bahan A"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(createShipmentMock).toHaveBeenCalledTimes(1));
}

/** A terminal read while the request runs, and the access coming back before the request settles. */
async function terminalReadAndBack() {
    detailMock.mockImplementation(async () => { throw new ApiClientError(403, "Ditolak"); });
    await refetchDetail();
    await screen.findByText("PO tidak ditemukan atau Anda tidak memiliki akses");
    expect(screen.queryByRole("dialog", { name: /Tambah Pengiriman/ })).toBeNull();
    const pending = screen.getAllByRole("alert").find((alert) => alert.textContent?.includes(PENDING_ALERT));
    expect(pending).toBeTruthy();
    detailMock.mockImplementation(async () => parsedDetail());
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

        expect(screen.queryByRole("button", { name: "Tambah Pengiriman" })).toBeNull();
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
        expect(toastSpy.mock.calls).toEqual([[{ title: "Pelacakan PO", message: "Pengiriman ditambahkan." }]]);
        expect(store.get(errorAtom).message).toBe("");
        await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Pengiriman" })).toBeTruthy());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });

    test("the POST succeeds after the sheet is gone: the lock clears and one success toast shows", async () => {
        const post = deferred();
        const toastSpy = toasts();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        expect(screen.queryByRole("button", { name: "Tambah Pengiriman" })).toBeNull();

        await act(async () => { post.resolve(SAVED); await post.promise; });

        await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Pengiriman" })).toBeTruthy());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
        expect(createShipmentMock).toHaveBeenCalledTimes(1);
        expect(toastSpy.mock.calls).toEqual([[{ title: "Pelacakan PO", message: "Pengiriman ditambahkan." }]]);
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
        await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Pengiriman" })).toBeTruthy());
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

    test("a proven failure of the first attempt clears the lock and shows the add action again", async () => {
        const post = deferred();
        renderDetail();
        await startSave(post);
        await terminalReadAndBack();
        expect(screen.queryByRole("button", { name: "Tambah Pengiriman" })).toBeNull();

        await act(async () => { post.reject(new ApiClientError(422, "Kuantitas tidak valid", { success: false, code: "VALIDATION_ERROR" })); await post.promise.catch(() => undefined); });

        await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Pengiriman" })).toBeTruthy());
        expect(screen.queryByText(PENDING_ALERT)).toBeNull();
    });
});
