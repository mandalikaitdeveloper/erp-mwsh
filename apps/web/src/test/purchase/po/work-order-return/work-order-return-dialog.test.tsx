// @vitest-environment jsdom
// T61 (BR9, BR10, AC13–AC16, DS-M03, DS-M04, DS-M07): the Kembalikan WO ke PPIC dialog with the service mocked.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type {
    ResponsePurchaseOrderWorkOrderReturnDTO,
    ResponsePurchaseOrderWorkOrderReturnPreviewDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const previewMock = vi.fn();
const returnMock = vi.fn();
const navigateMock = vi.fn();
vi.mock("@/features/purchase/po/work-order-return/work-order-return.service", () => ({
    previewWorkOrderReturn: (...args: unknown[]) => previewMock(...args),
    returnWorkOrders: (...args: unknown[]) => returnMock(...args),
}));
vi.mock("@/features/purchase/po/po.service", () => ({ detail: vi.fn(async () => ({})) }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => navigateMock };
});

import { WorkOrderReturnDialog } from "@/features/purchase/po/work-order-return/components/work-order-return-dialog";
import { buildItemLine, buildPurchaseOrder } from "../fixtures";

// D1: line A holds WO 1 (100 pcs) and a manual part of 5, line B holds WO 2, line C holds WO 3.
const line = (slug: string, name: string, qty: number, manual: number) => ({ ...buildItemLine({ slug, name, sku: slug.toUpperCase(), qty, price: 1, unitId: 11, unitName: "pcs", itemUnitId: 11, itemUnitName: "pcs", ratio: { n: "1", d: "1" } }), manual_qty: manual });
const unitOf = (id: number, qty: string) => ({ label: "Rekomendasi RM Lokal Jan 2027", work_order_ids: [id], allocations: [{ work_order_id: id, allocated_qty: qty }] });
const draft = (): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ status: "DRAFT" }),
    slug: "po-a",
    po_number: null,
    version: 3,
    items: [line("line-a", "Botol 30 ml", 105, 5), line("line-b", "Tutup", 50, 0), line("line-c", "Label", 30, 0)],
    has_recommendation_lines: true,
    recommendation_lines: {
        "line-a": { priority: "NORMAL", source_units: [unitOf(1, "100")] },
        "line-b": { priority: "NORMAL", source_units: [unitOf(2, "50")] },
        "line-c": { priority: "NORMAL", source_units: [unitOf(3, "30")] },
    },
} as unknown as ResponsePurchaseOrderDTO);

const previewOne: ResponsePurchaseOrderWorkOrderReturnPreviewDTO = {
    work_orders: [
        { work_order_id: 1, item_name: "Botol 30 ml", unit: "pcs", allocated_qty: "100", outcome: "RETURNED" },
        { work_order_id: 2, item_name: "Tutup", unit: "pcs", allocated_qty: "50", outcome: "KEPT" },
        { work_order_id: 3, item_name: "Label", unit: "pcs", allocated_qty: "30", outcome: "KEPT" },
    ],
    lines: [{ line_slug: "line-a", item_name: "Botol 30 ml", ordered_qty_before: "105", ordered_qty_after: "5", removed: false }],
    draft_deleted: false,
};
const previewOneRemoved: ResponsePurchaseOrderWorkOrderReturnPreviewDTO = {
    ...previewOne,
    lines: [{ line_slug: "line-a", item_name: "Botol 30 ml", ordered_qty_before: "100", ordered_qty_after: "0", removed: true }],
};
const previewAll: ResponsePurchaseOrderWorkOrderReturnPreviewDTO = {
    work_orders: previewOne.work_orders.map((order) => ({ ...order, outcome: "RETURNED" as const })),
    lines: [],
    draft_deleted: true,
};
const written = (over: Partial<ResponsePurchaseOrderWorkOrderReturnDTO["po"]> = {}): ResponsePurchaseOrderWorkOrderReturnDTO => ({
    po: { slug: "po-a", version: 4, deleted: false, ...over }, returned_work_order_ids: [1], replayed: false,
});

const user: AuthUser = { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } };
let store: ReturnType<typeof createStore>;
const onOpenChange = vi.fn();

function renderDialog(po: ResponsePurchaseOrderDTO = draft()) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
    return { ...render(<WorkOrderReturnDialog po={po} open onOpenChange={onOpenChange} />, { wrapper }), queryClient };
}

const box = (name: RegExp) => screen.getByRole("checkbox", { name });
const submitButton = () => screen.getByRole("button", { name: "Kembalikan" });
const reason = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const impact = () => screen.getByRole("region", { name: "Dampak" });
const debounce = () => act(async () => { await new Promise((done) => setTimeout(done, 400)); });
const rejection = (status: number, code: string) => new ApiClientError(status, code, { success: false, code, message: code });

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user);
    for (const mock of [previewMock, returnMock, navigateMock, onOpenChange]) mock.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("the checklist (BR9, ui.md U10)", () => {
    test("one checkbox per WO with its item, quantity, and unit label; a manual part is shown and not selectable", () => {
        renderDialog();
        expect(screen.getAllByRole("checkbox")).toHaveLength(3);
        expect(screen.getByText(/WO #1/)).toBeTruthy();
        expect(screen.getAllByText(/Botol 30 ml/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/Rekomendasi RM Lokal Jan 2027/).length).toBe(3);
        expect(screen.getByText("Manual 5 pcs")).toBeTruthy();
        expect(screen.queryByRole("checkbox", { name: /Manual/ })).toBeNull();
    });

    test("no WO is checked: Kembalikan is disabled and no preview goes out", async () => {
        renderDialog();
        await debounce();
        expect(previewMock).not.toHaveBeenCalled();
        expect((submitButton() as HTMLButtonElement).disabled).toBe(true);
    });
});

describe("the impact (BR10, AC16)", () => {
    test("AC16: WO #1 is returned (its line removed), WO #2 and WO #3 stay; the preview runs 300 ms after the change with the version and the ids", async () => {
        previewMock.mockResolvedValue(previewOneRemoved);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        expect(previewMock).not.toHaveBeenCalled();
        await waitFor(() => expect(within(impact()).getByText(/WO #1 dikembalikan ke PPIC \(baris Botol 30 ml dihapus\)/)).toBeTruthy());
        expect(previewMock.mock.calls).toEqual([["po-a", { expected_version: 3, work_order_ids: [1] }]]);
        expect(within(impact()).getByText("WO #2 tetap")).toBeTruthy();
        expect(within(impact()).getByText("WO #3 tetap")).toBeTruthy();
    });

    test("a line that keeps a quantity shows before → after", async () => {
        previewMock.mockResolvedValue(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        await waitFor(() => expect(within(impact()).getByText(/Botol 30 ml: 105 pcs → 5 pcs/)).toBeTruthy());
    });

    test("DS-M04: the impact region shows its own Skeleton while the preview loads, and Kembalikan waits", async () => {
        previewMock.mockImplementation(() => new Promise(() => undefined));
        renderDialog();
        fireEvent.click(box(/WO #1/));
        await debounce();
        expect(impact().getAttribute("aria-busy")).toBe("true");
        expect((submitButton() as HTMLButtonElement).disabled).toBe(true);
    });

    test("DS-M07, FQ07: a set that was previewed before keeps Kembalikan disabled until its refetch resolves", async () => {
        let resolveRefetch: (value: ResponsePurchaseOrderWorkOrderReturnPreviewDTO) => void = () => undefined;
        previewMock
            .mockResolvedValueOnce(previewOne)
            .mockResolvedValueOnce(previewAll)
            .mockImplementationOnce(() => new Promise((done) => { resolveRefetch = done; }));
        renderDialog();
        fireEvent.click(box(/WO #1/));
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        // Set B: WO #2 only.
        fireEvent.click(box(/WO #1/));
        fireEvent.click(box(/WO #2/));
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        // Back to set A: its answer is cached, its refetch is pending.
        fireEvent.click(box(/WO #2/));
        fireEvent.click(box(/WO #1/));
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(3));
        expect((submitButton() as HTMLButtonElement).disabled).toBe(true);
        await act(async () => { resolveRefetch(previewOne); });
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
    });

    test("a preview error shows an Alert with Coba Lagi, and Coba Lagi reads again", async () => {
        previewMock.mockRejectedValueOnce(rejection(500, "INTERNAL")).mockResolvedValueOnce(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        const retry = await screen.findByRole("button", { name: "Coba Lagi" });
        fireEvent.click(retry);
        await waitFor(() => expect(within(impact()).getByText(/WO #1 dikembalikan ke PPIC/)).toBeTruthy());
        expect(previewMock).toHaveBeenCalledTimes(2);
    });

    test("every WO checked shows the warning Alert with the draft label (AC14)", async () => {
        previewMock.mockResolvedValue(previewAll);
        renderDialog();
        for (const name of [/WO #1/, /WO #2/, /WO #3/]) fireEvent.click(box(name));
        expect(await screen.findByText("Semua WO dipilih. Draft po-a akan dihapus dan tercatat di Draft Logs.")).toBeTruthy();
    });

    test("one WO checked shows no deletion warning", async () => {
        previewMock.mockResolvedValue(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        await waitFor(() => expect(previewMock).toHaveBeenCalled());
        expect(screen.queryByText(/akan dihapus dan tercatat/)).toBeNull();
    });
});

describe("the write (BR9, AC13–AC15)", () => {
    const fill = async (preview = previewOne) => {
        previewMock.mockResolvedValue(preview);
        fireEvent.click(box(/WO #1/));
        fireEvent.change(reason(), { target: { value: "Qty berubah" } });
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
    };

    test("AC13: sends the version, the ids, the reason, and one key; toasts '1 WO dikembalikan ke PPIC' and closes", async () => {
        returnMock.mockResolvedValue(written());
        renderDialog();
        await fill();
        fireEvent.click(submitButton());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(returnMock.mock.calls).toEqual([["po-a", { expected_version: 3, work_order_ids: [1], reason: "Qty berubah", idempotency_key: expect.any(String) }, expect.any(Function)]]);
        expect(store.get(notificationAtom).message).toBe("1 WO dikembalikan ke PPIC");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("AC14: a deleted draft goes to the draft tab of the list with its toast", async () => {
        returnMock.mockResolvedValue(written({ version: null, deleted: true }));
        renderDialog();
        await fill(previewAll);
        fireEvent.click(submitButton());
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po", search: { tab: "draft" } }));
        expect(store.get(notificationAtom).message).toBe("Draft dihapus, WO dikembalikan ke PPIC");
    });

    test("the reason is required: an empty reason sends nothing and shows the message at the field", async () => {
        previewMock.mockResolvedValue(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(submitButton());
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(returnMock).not.toHaveBeenCalled();
    });

    test("AC15: a 409 WORK_ORDER_RETURN_INVALID_STATUS shows the Alert and unlocks the form", async () => {
        returnMock.mockRejectedValueOnce(rejection(409, "WORK_ORDER_RETURN_INVALID_STATUS"));
        renderDialog();
        await fill();
        fireEvent.click(submitButton());
        expect(await screen.findByText("Hanya draft yang dapat dikembalikan ke PPIC")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(reason().value).toBe("Qty berubah");
    });

    test("a 409 stale version shows the Alert with Muat Ulang", async () => {
        returnMock.mockRejectedValueOnce(rejection(409, "STALE_PURCHASE_ORDER_VERSION"));
        renderDialog();
        await fill();
        fireEvent.click(submitButton());
        expect(await screen.findByText(/Draft sudah diubah orang lain/)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("a 400 on reason shows at the field", async () => {
        returnMock.mockRejectedValueOnce(new ApiClientError(400, "VALIDATION_ERROR", {
            success: false, code: "VALIDATION_ERROR", message: "Validasi gagal", details: [{ path: ["reason"], message: "Alasan maksimal 500 karakter" }],
        }));
        renderDialog();
        await fill();
        fireEvent.click(submitButton());
        expect(await screen.findByText("Alasan maksimal 500 karakter")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});

describe("a lost answer (DS-M07, FQ08)", () => {
    test("shows the uncertain notice; Kirim Ulang sends the same body and key and the replay closes the dialog", async () => {
        returnMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline"))).mockResolvedValueOnce({ ...written(), replayed: true });
        previewMock.mockResolvedValue(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        fireEvent.change(reason(), { target: { value: "Qty berubah" } });
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(submitButton());

        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(returnMock).toHaveBeenCalledTimes(2);
        expect(returnMock.mock.calls[1]?.[1]).toEqual(returnMock.mock.calls[0]?.[1]);
    });

    test("closing while uncertain asks first", async () => {
        returnMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        previewMock.mockResolvedValue(previewOne);
        renderDialog();
        fireEvent.click(box(/WO #1/));
        fireEvent.change(reason(), { target: { value: "Qty berubah" } });
        await waitFor(() => expect((submitButton() as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(submitButton());
        await screen.findByText("Status penyimpanan belum pasti");

        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});
