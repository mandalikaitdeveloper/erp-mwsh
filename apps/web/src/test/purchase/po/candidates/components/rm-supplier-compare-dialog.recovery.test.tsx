/** @vitest-environment jsdom */
// CODE review r2 on "Tambah ke PO" (P1-R2-F1, F2, F5, F6; P2-R2-F5, F6, F9, F10):
// - the attempt lives on the PO list page, so its recovery stays when the row leaves the list, the sheet closes, or the category changes;
// - "Kirim Ulang" needs the read and the write access, and a 403 of the supplier read blocks it while the attempt stays;
// - the quantity and the rate of an unknown attempt are read-only, and the sheet asks before it closes;
// - a failed reread after a committed add shows "Tersimpan, tetapi data gagal dimuat ulang" with "Muat Ulang".
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => granted.has(key), hasAny: (keys: readonly string[]) => keys.some((key) => granted.has(key)) }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children, to }: { children?: ReactNode; to?: string }) => <a href={to}>{children}</a>,
}));

import { ApiClientError, ApiOutcomeUnknownError, apiFetch } from "@/lib/api";
import { AddToPoProvider, AddToPoRecovery } from "@/features/purchase/po/candidates/components/add-to-po-outcome";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom, notificationAtom } from "@/shared/store";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = itemIdOf("rm-a");
const LIST_PATH = "/purchase/po/candidates/general/local";
const SUPPLIERS_PATH = `${LIST_PATH}/${ITEM_ID}/suppliers`;
const ADD_PATH = `${LIST_PATH}/${ITEM_ID}/add-to-draft`;
const KEYS = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localCandidateApprove];
const supplier = (currency: "IDR" | "USD" = "IDR") => ({ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency, unit_price: currency === "IDR" ? 1000 : 5, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null });
const rates = { id: "00000000-0000-4000-8000-000000000001", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-15T00:00:00.000Z", stale: false };
const row: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"), month: 1, year: 2027, approved_qty: 30, allocated_qty: 0, remaining_qty: 30, work_order_flow: "LEGACY",
    work_order_id: 7, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 30, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
};
const approversPayload = { approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] };
const lostAnswer = () => Promise.reject(new ApiOutcomeUnknownError("network", new Error("offline")));
const adds = () => apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"));
const sentOf = (call: number) => (adds()[call]?.[1] as { json: { idempotency_key: string; qty: number } }).json;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

/** The routes of the page. `list`, `suppliers`, and `add` are replaced by a test to change one answer. */
const routes = {
    list: (): Promise<unknown> => Promise.resolve([row]),
    suppliers: (): Promise<unknown> => Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier()] }),
    add: (): Promise<unknown> => lostAnswer(),
};
beforeEach(() => {
    apiFetchMock.mockReset();
    routes.list = () => Promise.resolve([row]);
    routes.suppliers = () => Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [supplier()] });
    routes.add = () => lostAnswer();
    apiFetchMock.mockImplementation((path) => {
        const url = String(path);
        if (url === LIST_PATH || url === "/purchase/po/candidates/general/import") return routes.list();
        if (url.endsWith("/approvers")) return Promise.resolve(approversPayload);
        if (url === SUPPLIERS_PATH) return routes.suppliers();
        if (url === ADD_PATH) return routes.add();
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
});

const page = (category: "LOCAL" | "IMPORT" = "LOCAL") => (
    <AddToPoProvider>
        <AddToPoRecovery />
        <PurchaseOrderCandidatesCard key={category} category={category} period={{ month: 1, year: 2027 }} onPeriodChange={vi.fn()} />
    </AddToPoProvider>
);
const NOTICE = "Status Tambah ke PO belum pasti";

describe("the recovery of a lost 'Tambah ke PO' stays on the page (P1-R2-F1, P2-R2-F5)", () => {
    test("the last allocation, a lost answer, 'Periksa Data' removes the row: the sheet closes, the page notice stays, and 'Kirim Ulang' replays the first key and body", async () => {
        render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));

        // The first request committed and used the last quantity: the reread no longer lists the row.
        routes.list = () => Promise.resolve([]);
        const sheetNotice = screen.getAllByText(NOTICE).map((node) => node.closest("[data-slot=alert]") as HTMLElement).find((node) => node.closest("[role=dialog]") !== null)!;
        fireEvent.click(within(sheetNotice).getByRole("button", { name: "Periksa Data" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getAllByText(NOTICE)).toHaveLength(1);
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(adds()).toHaveLength(2));
        expect(sentOf(1)).toEqual(sentOf(0));
        await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
        expect(getDefaultStore().get(notificationAtom).title).toBe("Bahan baku ditambahkan ke draf PO");
    });

    test("a 403 reread after 'Periksa Data' also keeps the recovery", async () => {
        render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));

        routes.list = () => Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }));
        const sheetNotice = screen.getAllByText(NOTICE).map((node) => node.closest("[data-slot=alert]") as HTMLElement).find((node) => node.closest("[role=dialog]") !== null)!;
        fireEvent.click(within(sheetNotice).getByRole("button", { name: "Periksa Data" }));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    });

    test("a change of the category removes the card that held the attempt, and the recovery stays", async () => {
        const view = render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));
        granted = new Set([...KEYS, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]);
        routes.list = () => Promise.resolve([]);

        view.rerender(page("IMPORT"));

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(await screen.findByText(NOTICE)).toBeDefined();
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(adds()).toHaveLength(2));
        expect(sentOf(1)).toEqual(sentOf(0));
    });
});

describe("'Kirim Ulang' needs the read and the write access (P1-R2-F2, P2-R2-F6, R37)", () => {
    test("the read key lost while the attempt is unknown: no 'Kirim Ulang', the reason shows, and the attempt stays", async () => {
        const view = render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));

        // The session lost the read key and keeps a Forecast key (an act-as session, for example); the page renders again.
        granted = new Set([PERMISSIONS.purchase.localWrite, PERMISSIONS.forecastRm.submit]);
        view.rerender(page());

        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses baca PO Lokal").length).toBeGreaterThan(0);
        expect(screen.getAllByText(NOTICE).length).toBeGreaterThan(0);
        expect(adds()).toHaveLength(1);
    });

    test("the write key lost: the reason names the write access", async () => {
        const view = render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));

        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        view.rerender(page());

        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses tulis PO Lokal").length).toBeGreaterThan(0);
        expect(adds()).toHaveLength(1);
    });

    test("the supplier read answers 403 while the attempt is unknown: the sheet blocks 'Kirim Ulang' and sends no POST", async () => {
        render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));

        routes.suppliers = () => Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }));
        const sheetNotice = screen.getAllByText(NOTICE).map((node) => node.closest("[data-slot=alert]") as HTMLElement).find((node) => node.closest("[role=dialog]") !== null)!;
        fireEvent.click(within(sheetNotice).getByRole("button", { name: "Periksa Data" }));

        await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
        expect(screen.getAllByText("Perlu akses baca PO Lokal").length).toBeGreaterThan(0);
        expect(adds()).toHaveLength(1);
        expect(screen.getAllByText(NOTICE).length).toBeGreaterThan(0);
    });
});

describe("the attempt shows its own values, and the sheet asks before it closes (P1-R2-F5, P2-R2-F10)", () => {
    const sheet = (onOpenChange: (open: boolean) => void = () => {}) => (
        <RmSupplierCompareDialog scope="LOCAL" itemId={ITEM_ID} itemSku="RM-A" defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={1} year={2027}
            open onOpenChange={onOpenChange} createPerm={PERMISSIONS.purchase.localWrite} />
    );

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
        expect((adds()[0]?.[1] as { json: { exchange_rate: number } }).json.exchange_rate).toBe(15800);
    });

    test("closing the sheet with an unknown result asks first, and 'Batal' keeps the sheet", async () => {
        const onOpenChange = vi.fn();
        render(sheet(onOpenChange), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText(NOTICE);

        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        const ask = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(within(ask).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tutup tanpa memastikan status?" })).toBeNull());
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("confirming 'Tutup' closes the sheet and keeps the attempt", async () => {
        const onOpenChange = vi.fn();
        const view = render(sheet(onOpenChange), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));
        await screen.findByText(NOTICE);

        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        view.rerender(sheet(onOpenChange));
        expect(screen.getByText(NOTICE)).toBeDefined();
    });

    test("a sheet without an unknown result closes at once (regression)", async () => {
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        const onOpenChange = vi.fn();
        render(sheet(onOpenChange), { wrapper });
        await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        fireEvent.keyDown(screen.getAllByRole("dialog")[0]!, { key: "Escape" });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });
});

describe("a failed reread after a committed add is shown (P1-R2-F6, P2-R2-F9)", () => {
    test("the add is saved, the reread fails: the page says so with 'Muat Ulang', and a good reread clears it", async () => {
        routes.add = () => Promise.resolve(fullDraftPoFixture);
        render(page(), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        routes.list = () => Promise.reject(new ApiClientError(500, "boom", { code: "INTERNAL_SERVER_ERROR" }));
        fireEvent.click(add);

        expect(await screen.findByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeDefined();
        expect(getDefaultStore().get(notificationAtom).title).toBe("Bahan baku ditambahkan ke draf PO");

        routes.list = () => Promise.resolve([row]);
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull());
    });
});
