/** @vitest-environment jsdom */
// P1-R1-F4: a lost "Tambah ke PO" answer is an uncertain outcome. The sheet keeps the key and the payload of the first
// request for "Kirim Ulang", also across a close and a reopen, until an answer proves the result (DS-M07, FS10).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { ApiClientError, ApiOutcomeUnknownError, apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { errorAtom, notificationAtom } from "@/shared/store";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = itemIdOf("rm-a");
const OTHER_ITEM_ID = itemIdOf("rm-b");
const SUPPLIERS_PATH = `/purchase/po/candidates/general/local/${ITEM_ID}/suppliers`;
const OTHER_SUPPLIERS_PATH = `/purchase/po/candidates/general/local/${OTHER_ITEM_ID}/suppliers`;
const ADD_PATH = `/purchase/po/candidates/general/local/${ITEM_ID}/add-to-draft`;
const supplier = { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null };
const adds = () => apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"));
const sentOf = (call: number) => (adds()[call]?.[1] as { json: { idempotency_key: string; qty: number; expected_work_order_version: number } }).json;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const sheet = (props: { open?: boolean; itemId?: string; workOrderId?: number; onOpenChange?: (open: boolean) => void } = {}) => (
    <RmSupplierCompareDialog itemId={props.itemId ?? ITEM_ID} itemSku="RM-A" defaultQty={10} remainingQty={10} workOrderId={props.workOrderId ?? 7} workOrderVersion={1} month={11} year={2026}
        open={props.open ?? true} onOpenChange={props.onOpenChange ?? (() => {})} />
);
const lostAnswer = () => Promise.reject(new ApiOutcomeUnknownError("network", new Error("offline")));

beforeEach(() => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation((path) => {
        if (String(path) === SUPPLIERS_PATH) return Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier] });
        if (String(path) === OTHER_SUPPLIERS_PATH) return Promise.resolve({ ...itemFields("rm-b", "RM B", "RM-B"), suppliers: [supplier] });
        if (String(path) === "/master/exchange-rates") return Promise.reject(new Error("not needed"));
        return Promise.reject(new Error(`unexpected ${String(path)}`));
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    getDefaultStore().set(errorAtom, { message: "" });
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
});
afterEach(() => {
    cleanup();
    client.clear();
});

const addThatLosesItsAnswer = () => {
    const base = apiFetchMock.getMockImplementation()!;
    apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH ? lostAnswer() : base(path, options));
    return base;
};

describe("a lost 'Tambah ke PO' answer (P1-R1-F4)", () => {
    test("the sheet shows the uncertain state, blocks a second add, and 'Kirim Ulang' sends the first body with the first key", async () => {
        const base = addThatLosesItsAnswer();
        render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));

        expect(await screen.findByText("Status Tambah ke PO belum pasti")).toBeDefined();
        expect((screen.getByRole("button", { name: "Tambah ke PO Supplier A" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.queryByText("Gagal menambahkan RM ke PO")).toBeNull();

        apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH ? Promise.resolve(fullDraftPoFixture) : base(path, options));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));

        expect(sentOf(1)).toEqual(sentOf(0));
        await waitFor(() => expect(screen.queryByText("Status Tambah ke PO belum pasti")).toBeNull());
    });

    test("a close and a reopen keep the uncertain state, and the resend still carries the first key and quantity", async () => {
        const base = addThatLosesItsAnswer();
        const view = render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText("Status Tambah ke PO belum pasti");

        view.rerender(sheet({ open: false }));
        view.rerender(sheet({ open: true }));
        expect(await screen.findByText("Status Tambah ke PO belum pasti")).toBeDefined();
        expect((await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }) as HTMLButtonElement).disabled).toBe(true);

        apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH ? Promise.resolve(fullDraftPoFixture) : base(path, options));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        expect(sentOf(1).idempotency_key).toBe(sentOf(0).idempotency_key);
        expect(sentOf(1).qty).toBe(sentOf(0).qty);
    });

    test("the answer of a 502 without a body is uncertain too, not a plain failure", async () => {
        const base = apiFetchMock.getMockImplementation()!;
        apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH ? Promise.reject(new ApiClientError(502, "Bad Gateway")) : base(path, options));
        render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));

        expect(await screen.findByText("Status Tambah ke PO belum pasti")).toBeDefined();
        expect(screen.queryByText("Bad Gateway")).toBeNull();
    });

    test("a lost answer after the last allocation closed the unit: the resend replays 200, with no 'unit selesai' message", async () => {
        const base = addThatLosesItsAnswer();
        const onOpenChange = vi.fn();
        render(sheet({ onOpenChange }), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText("Status Tambah ke PO belum pasti");

        // The first request committed. The server replays its stored result for the same key.
        apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH ? Promise.resolve(fullDraftPoFixture) : base(path, options));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(adds()).toHaveLength(2);
        expect(getDefaultStore().get(errorAtom).message).toBe("");
        expect(getDefaultStore().get(notificationAtom).title).toBe("Bahan baku ditambahkan ke draf PO");
    });

    test("a resend that the server refuses with 409 RECOMMENDATION_LEGACY_CLOSED ends the uncertain state and shows the closed text", async () => {
        const base = addThatLosesItsAnswer();
        render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText("Status Tambah ke PO belum pasti");

        apiFetchMock.mockImplementation((path, options) => String(path) === ADD_PATH
            ? Promise.reject(new ApiClientError(409, "Unit lama sudah selesai", { code: "RECOMMENDATION_LEGACY_CLOSED" }))
            : base(path, options));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Unit lama sudah selesai. Tidak ada aksi lagi."));
        await waitFor(() => expect(screen.queryByText("Status Tambah ke PO belum pasti")).toBeNull());
    });

    test("another row cannot add while the attempt of this row is unknown, and the reason names the row", async () => {
        addThatLosesItsAnswer();
        const view = render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText("Status Tambah ke PO belum pasti");

        view.rerender(sheet({ itemId: OTHER_ITEM_ID, workOrderId: 9 }));

        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText(/Tambah ke PO untuk RM-A belum pasti/)).toBeDefined();
        expect(screen.queryByText("Status Tambah ke PO belum pasti")).toBeNull();
        expect(adds()).toHaveLength(1);
    });
});
