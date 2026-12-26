/** @vitest-environment jsdom */
// CODE review r3, the simplified recovery of "Tambah ke PO" (user decision 2026-12-25): the sheet owns its attempt with the standard
// outcome layer, and the attempt lasts as long as the sheet. A close that the user confirms, or that the screen forces, ends it.
// "Kirim Ulang" checks the read and the write access right before the send, and a 403 of the supplier read stays until a read
// succeeds (P1-R3-F2, P2-R3-F5). The quantity and the rate of an unknown attempt are read-only (P1-R2-F5, P2-R2-F10).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => granted.has(key), hasAny: (keys: readonly string[]) => keys.some((key) => granted.has(key)) }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children, to }: { children?: ReactNode; to?: string }) => <a href={to}>{children}</a>,
}));

import { ApiClientError, ApiOutcomeUnknownError, apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom, notificationAtom } from "@/shared/store";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = itemIdOf("rm-a");
const SUPPLIERS_PATH = `/purchase/po/candidates/general/local/${ITEM_ID}/suppliers`;
const ADD_PATH = `/purchase/po/candidates/general/local/${ITEM_ID}/add-to-draft`;
const KEYS = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite];
const supplier = (currency: "IDR" | "USD" = "IDR") => ({ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency, unit_price: currency === "IDR" ? 1000 : 5, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null });
const rates = { id: "00000000-0000-4000-8000-000000000001", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-15T00:00:00.000Z", stale: false };
const NOTICE = "Status Tambah ke PO belum pasti";
const adds = () => apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"));
const sentOf = (call: number) => (adds()[call]?.[1] as { json: { idempotency_key: string; qty: number; exchange_rate?: number } }).json;
const lostAnswer = () => Promise.reject(new ApiOutcomeUnknownError("network", new Error("offline")));

type SendOptions = { isCurrent?: (() => boolean) & { beforeSend?: () => boolean } } | undefined;
const routes = {
    suppliers: (): Promise<unknown> => Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier()] }),
    add: (_options?: SendOptions): Promise<unknown> => lostAnswer(),
};
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const ITEM_B_ID = itemIdOf("rm-b");
const SUPPLIERS_B_PATH = `/purchase/po/candidates/general/local/${ITEM_B_ID}/suppliers`;
const sheetOf = (key: "rm-a" | "rm-b", open = true, onOpenChange: (next: boolean) => void = () => {}) => (
    <RmSupplierCompareDialog scope="LOCAL" itemId={itemIdOf(key)} itemSku={key === "rm-a" ? "RM-A" : "RM-B"} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={1} year={2027}
        open={open} onOpenChange={onOpenChange} createPerm={PERMISSIONS.purchase.localWrite} />
);
const sheet = (open = true, onOpenChange: (next: boolean) => void = () => {}) => sheetOf("rm-a", open, onOpenChange);

beforeEach(() => {
    apiFetchMock.mockReset();
    routes.suppliers = () => Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier()] });
    routes.add = () => lostAnswer();
    apiFetchMock.mockImplementation((path, options) => {
        const url = String(path);
        if (url === SUPPLIERS_PATH) return routes.suppliers();
        if (url === SUPPLIERS_B_PATH) return Promise.resolve({ ...itemFields("rm-b", "RM B", "RM-B"), suppliers: [supplier()] });
        if (url === ADD_PATH) return routes.add(options as SendOptions);
        if (url === "/master/exchange-rates") return Promise.resolve(rates);
        return Promise.reject(new Error(`unexpected ${url}`));
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set(KEYS);
    getDefaultStore().set(errorAtom, { message: "" });
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
});
afterEach(() => {
    cleanup();
    client.clear();
    onlineManager.setOnline(true);
});

const addAndLose = async (element: ReactNode = sheet()) => {
    const view = render(element, { wrapper });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
    await screen.findByText(NOTICE);
    return view;
};

describe("the attempt lasts as long as its sheet (user decision 2026-12-25)", () => {
    test("the user confirms 'Tutup': the attempt ends, and the next open starts clean with a new key", async () => {
        const onOpenChange = vi.fn();
        const view = await addAndLose(sheet(true, onOpenChange));
        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

        view.rerender(sheet(false, onOpenChange));
        view.rerender(sheet(true, onOpenChange));

        await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect(screen.queryByText(NOTICE)).toBeNull();
        expect((screen.getByRole("button", { name: "Tambah ke PO Supplier A" }) as HTMLButtonElement).disabled).toBe(false);
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        fireEvent.click(screen.getByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        expect(sentOf(1).idempotency_key).not.toBe(sentOf(0).idempotency_key);
    });

    test("the screen closes the sheet (the row left the list): the attempt ends with it", async () => {
        const view = await addAndLose();
        view.rerender(sheet(false));
        view.rerender(sheet(true));
        await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect(screen.queryByText(NOTICE)).toBeNull();
    });

    test("'Batal' on the close confirmation keeps the sheet and the attempt", async () => {
        const onOpenChange = vi.fn();
        await addAndLose(sheet(true, onOpenChange));
        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        const ask = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(ask).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tutup tanpa memastikan status?" })).toBeNull());
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByText(NOTICE)).toBeDefined();
    });
});

describe("'Kirim Ulang' checks the access right before the send (P1-R3-F2, P2-R3-F5)", () => {
    test("the write key lost while the resend waits for the network: the POST never leaves, and the attempt stays", async () => {
        await addAndLose();
        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        granted = new Set([PERMISSIONS.purchase.localRead]);
        onlineManager.setOnline(true);
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
        expect(adds()).toHaveLength(1);
        expect(screen.getByText(NOTICE)).toBeDefined();
    });

    test("the supplier read answers 403: 'Kirim Ulang' goes, and a later 503 does not bring it back", async () => {
        await addAndLose();
        routes.suppliers = () => Promise.reject(new ApiClientError(403, "Forbidden", { success: false, error: "ForbiddenError", code: "FORBIDDEN" }));
        const notice = screen.getByText(NOTICE).closest("[data-slot=alert]") as HTMLElement;
        fireEvent.click(within(notice).getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses baca PO Lokal").length).toBeGreaterThan(0);

        routes.suppliers = () => Promise.reject(new ApiClientError(503, "Layanan sibuk", { success: false, error: "ServiceUnavailableError", code: "SERVICE_UNAVAILABLE" }));
        fireEvent.click(within(screen.getByText(NOTICE).closest("[data-slot=alert]") as HTMLElement).getByRole("button", { name: "Periksa Data" }));
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(adds()).toHaveLength(1);
    });

    test("the read key lost: 'Kirim Ulang' is blocked with the reason", async () => {
        const view = await addAndLose();
        granted = new Set([PERMISSIONS.purchase.localWrite]);
        view.rerender(sheet());
        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses baca PO Lokal").length).toBeGreaterThan(0);
        expect(adds()).toHaveLength(1);
    });

    test("the write key lost: the reason names the write access", async () => {
        const view = await addAndLose();
        granted = new Set([PERMISSIONS.purchase.localRead]);
        view.rerender(sheet());
        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses tulis PO Lokal").length).toBeGreaterThan(0);
    });

    test("with the access in place, 'Kirim Ulang' replays the first key and body (regression)", async () => {
        await addAndLose();
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        expect(sentOf(1)).toEqual(sentOf(0));
    });
});

const settle = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

describe("the access is read again before the resend that follows a token refresh (P1-R4-F2, P2-R4-F2)", () => {
    // The transport sends the POST a second time after a 401 and a refresh; it asks `isCurrent.beforeSend` first. The mock below
    // plays that second send: the access is lost while the token refreshes.
    test.each([
        ["the read key", [PERMISSIONS.purchase.localWrite], "Perlu akses baca PO Lokal"],
        ["the write key", [PERMISSIONS.purchase.localRead], "Perlu akses tulis PO Lokal"],
    ])("%s is lost during the refresh: the POST never leaves again, and the attempt keeps its key and body", async (_name, left, reason) => {
        const view = await addAndLose();
        let sentAgain = 0;
        routes.add = async (options) => {
            granted = new Set(left);
            if (options?.isCurrent?.beforeSend?.() === false) throw new ApiOutcomeUnknownError("identity", new ApiClientError(401, "stale"));
            sentAgain += 1;
            return fullDraftPoFixture;
        };
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        await settle();

        expect(sentAgain).toBe(0);
        expect(screen.getByText(NOTICE)).toBeDefined();
        expect(screen.getAllByText(reason).length).toBeGreaterThan(0);

        // The keys are back: the sheet reads them at the next render, and "Kirim Ulang" sends the first key and body.
        granted = new Set(KEYS);
        view.rerender(sheet());
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(3));
        expect(sentOf(2)).toEqual(sentOf(0));
    });
});

const forbidden = () => new ApiClientError(403, "Forbidden", { success: false, error: "ForbiddenError", code: "FORBIDDEN" });
const supplierKey = candidatesKeys.suppliers("LOCAL", ITEM_ID);

describe("every physical POST reads the access of the attempt, not of the row on screen (R5-F1)", () => {
    test("the write key is lost while the first POST waits for the network: it never leaves", async () => {
        render(sheet(), { wrapper });
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        onlineManager.setOnline(false);
        fireEvent.click(add);
        granted = new Set([PERMISSIONS.purchase.localRead]);
        onlineManager.setOnline(true);
        await settle(60);
        expect(adds()).toHaveLength(0);
    });

    test("the supplier read answers 403 while the token refreshes, before the sheet reacts: the second POST never leaves", async () => {
        await addAndLose();
        let sentAgain = 0;
        routes.add = async (options) => {
            routes.suppliers = () => Promise.reject(forbidden());
            await client.refetchQueries({ queryKey: supplierKey, type: "all" });
            if (options?.isCurrent?.beforeSend?.() === false) throw new ApiOutcomeUnknownError("identity", new ApiClientError(401, "stale"));
            sentAgain += 1;
            return fullDraftPoFixture;
        };
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        await settle();
        expect(sentAgain).toBe(0);
    });

    test("the sheet moves to another RM during the refresh: the 403 of the RM in the attempt still stops the second POST", async () => {
        const view = await addAndLose();
        let sentAgain = 0;
        routes.add = async (options) => {
            routes.suppliers = () => Promise.reject(forbidden());
            await client.refetchQueries({ queryKey: supplierKey, type: "all" });
            await act(async () => { view.rerender(sheetOf("rm-b")); });
            if (options?.isCurrent?.beforeSend?.() === false) throw new ApiOutcomeUnknownError("identity", new ApiClientError(401, "stale"));
            sentAgain += 1;
            return fullDraftPoFixture;
        };
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        await settle();
        expect(sentAgain).toBe(0);
    });
});

describe("an access refusal before the first POST leaves is a clean refusal, not an unknown result (R6-F1)", () => {
    const readError = () => getDefaultStore().get(errorAtom).message;

    test("the write key is lost while the first POST waits: no notice, no 'Kirim Ulang', the reason shows, and the next add sends", async () => {
        const view = render(sheet(), { wrapper });
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        onlineManager.setOnline(false);
        fireEvent.click(add);
        granted = new Set([PERMISSIONS.purchase.localRead]);
        onlineManager.setOnline(true);
        await settle(60);

        expect(adds()).toHaveLength(0);
        expect(screen.queryByText(NOTICE)).toBeNull();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(readError()).toBe("Perlu akses tulis PO Lokal");

        granted = new Set(KEYS);
        view.rerender(sheet());
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        const again = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((again as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(again);
        await waitFor(() => expect(adds()).toHaveLength(1));
    });

    test("the write key is lost while the token refreshes after the first POST got 401: the second POST never leaves and the form is not locked", async () => {
        let sentAgain = 0;
        routes.add = async (options) => {
            granted = new Set([PERMISSIONS.purchase.localRead]);
            if (options?.isCurrent?.beforeSend?.() === false) throw new ApiOutcomeUnknownError("identity", new ApiClientError(401, "stale"));
            sentAgain += 1;
            return fullDraftPoFixture;
        };
        render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(adds()).toHaveLength(1));
        await settle();

        expect(sentAgain).toBe(0);
        expect(screen.queryByText(NOTICE)).toBeNull();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        expect(readError()).toBe("Perlu akses tulis PO Lokal");
    });
});

describe("the attempt of a sheet that was forced closed ends with its send, also when another sheet is open (R5-F2)", () => {
    test("WO A leaves the list during its send, WO B opens, the answer of A is lost: B is not blocked", async () => {
        let fail: (error: unknown) => void = () => undefined;
        routes.add = () => new Promise((_resolve, reject) => { fail = reject; });
        const view = render(sheetOf("rm-a"), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(adds()).toHaveLength(1));

        view.rerender(sheetOf("rm-a", false));
        view.rerender(sheetOf("rm-b"));
        await act(async () => { fail(new ApiOutcomeUnknownError("network", new Error("offline"))); await new Promise((resolve) => setTimeout(resolve, 30)); });

        const addB = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect(screen.queryByText(/belum pasti/)).toBeNull();
        expect((addB as HTMLButtonElement).disabled).toBe(false);
    });
});

describe("the user cannot close the sheet while a send runs (P1-R4-F4, P2-R4-F3)", () => {
    test("Escape while the first send runs keeps the sheet open", async () => {
        const onOpenChange = vi.fn();
        let finish: (value: unknown) => void = () => undefined;
        routes.add = () => new Promise((resolve) => { finish = resolve; });
        render(sheet(true, onOpenChange), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(adds()).toHaveLength(1));

        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        await settle();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);

        await act(async () => { finish(fullDraftPoFixture); await new Promise((resolve) => setTimeout(resolve, 30)); });
    });

    test("a data change closes the sheet during the first send and the answer is lost: the next open starts clean", async () => {
        let fail: (error: unknown) => void = () => undefined;
        routes.add = () => new Promise((_resolve, reject) => { fail = reject; });
        const view = render(sheet(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(adds()).toHaveLength(1));

        view.rerender(sheet(false));
        await act(async () => { fail(new ApiOutcomeUnknownError("network", new Error("offline"))); await new Promise((resolve) => setTimeout(resolve, 30)); });
        view.rerender(sheet(true));

        await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect(screen.queryByText(NOTICE)).toBeNull();
        expect((screen.getByRole("button", { name: "Tambah ke PO Supplier A" }) as HTMLButtonElement).disabled).toBe(false);
    });
});

describe("the attempt shows its own values (P1-R2-F5, P2-R2-F10)", () => {
    test("the quantity is read-only and shows the quantity of the first request", async () => {
        render(sheet(), { wrapper });
        fireEvent.change(await screen.findByRole("spinbutton", { name: "Qty" }), { target: { value: "4" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText(NOTICE);
        const qty = screen.getByRole("spinbutton", { name: "Qty" }) as HTMLInputElement;
        expect(qty.readOnly).toBe(true);
        expect(qty.value).toBe("4");
        fireEvent.change(qty, { target: { value: "9" } });
        expect(qty.value).toBe("4");
    });

    test("a typed rate becomes a read-only line with the rate of the first request", async () => {
        routes.suppliers = () => Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier("USD")] });
        render(sheet(), { wrapper });
        const rate = await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
        await waitFor(() => expect((rate as HTMLInputElement).value).toBe("16000"));
        fireEvent.change(rate, { target: { value: "15800" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText(NOTICE);
        expect(screen.queryByRole("spinbutton", { name: "Kurs kesepakatan USD" })).toBeNull();
        expect(screen.getByText(/Kurs percobaan: USD 1 = 15\.800/)).toBeDefined();
        expect(sentOf(0).exchange_rate).toBe(15800);
    });
});
