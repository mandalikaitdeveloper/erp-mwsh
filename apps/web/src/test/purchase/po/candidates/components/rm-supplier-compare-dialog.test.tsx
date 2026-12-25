/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isValidElement, type ReactNode } from "react";
import { getDefaultStore } from "jotai";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
let grantedPermissions = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => grantedPermissions.has(permission) }),
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";
import { itemFields, itemIdOf } from "../item-fixtures";

// The path literals below hold `itemIdOf("rm-a")`.
const ITEM_ID = itemIdOf("rm-a");
const A_FIELDS = itemFields("rm-a", "RM A", "RM-A");
import { notificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";

const apiFetchMock = vi.mocked(apiFetch);

const currentRates = {
    id: "00000000-0000-4000-8000-000000000001",
    base: "IDR" as const,
    rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 },
    fetched_at: "2026-08-15T00:00:00.000Z",
    stale: false,
};

type MockSupplier = {
    supplier_slug: string;
    supplier_code: string;
    supplier_name: string;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    unit_price: number;
    min_buy: number | null;
    lead_time: number | null;
    is_preferred: boolean;
    merge_draft?: { slug: string; exchange_rate: number } | null;
};

/** Route-aware mock for the dialog's two read queries (suppliers + rates). */
function mockCompareData(suppliers: MockSupplier[], rates: typeof currentRates | Error = currentRates) {
    apiFetchMock.mockImplementation((path) => {
        if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") {
            return Promise.resolve({ ...A_FIELDS, suppliers: suppliers.map((supplier) => ({ merge_draft: null, ...supplier })) });
        }
        if (path === "/master/exchange-rates") {
            return rates instanceof Error ? Promise.reject(rates) : Promise.resolve(rates);
        }
        return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
}

// Add-to-draft calls only; the dialog refetches suppliers and rates after an add.
const addCalls = () => apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"));

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
    grantedPermissions = new Set([
        PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.fragranceWrite,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead,
    ]);
    getDefaultStore().set(notificationAtom, { title: "", message: "" });
});

describe("RmSupplierCompareDialog", () => {
    test("hides supplier options and skips supplier and exchange-rate queries while the Work Order is draft", async () => {
        mockCompareData([
            { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null },
        ]);

        render(
            <RmSupplierCompareDialog
                itemId={ITEM_ID}
                defaultQty={30}
                workOrderId={10}
                workOrderVersion={1}
                workOrderStatus="DRAFT"
                month={8}
                year={2026}
                open
                onOpenChange={() => {}}
            />,
            { wrapper },
        );

        expect(screen.getByRole("heading", { name: /WO Menunggu Persetujuan/i })).toBeDefined();
        expect(screen.getByText((_, element) =>
            element?.tagName === "SPAN" && element.textContent?.includes("Work Order masih berstatus DRAFT") === true,
        )).toBeDefined();
        expect(screen.queryByText("Supplier A")).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.queryByRole("spinbutton", { name: /qty/i })).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    const fragranceSuppliers = () =>
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
    const renderFragrance = () =>
        render(<RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} />, { wrapper });

    // The supplier lookup needs the read key (api.md:249): without it no supplier request leaves and no add button exists (P2-R1-F6).
    // The file rm-supplier-compare-dialog.access.test.tsx covers the 403, the lost key, and the contract-true responses.
    test("R37: Given no read key and no write key, then the dialog shows one 'Perlu akses baca PO Fragrance' and sends no supplier request", async () => {
        grantedPermissions.clear();
        fragranceSuppliers();
        renderFragrance();
        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeTruthy();
        expect(screen.getAllByText(/^Perlu akses/)).toHaveLength(1);
        expect(screen.queryByRole("button", { name: "Tambah ke PO Supplier A" })).toBeNull();
        expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/suppliers"))).toHaveLength(0);
    });
    test("R37: Given the write key without the read key, then the dialog shows the read reason and sends no supplier GET and no add request", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceWrite]);
        fragranceSuppliers();
        renderFragrance();
        expect(await screen.findByText("Perlu akses baca PO Fragrance")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Tambah ke PO Supplier A" })).toBeNull();
        expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/suppliers"))).toHaveLength(0);
        expect(addCalls()).toHaveLength(0);
    });
    test("R37: Given the read key without the write key, then Tambah ke PO is disabled with 'Perlu akses tulis PO Fragrance'", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceRead]);
        fragranceSuppliers();
        renderFragrance();
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Perlu akses tulis PO Fragrance")).toBeTruthy();
        expect(screen.queryByText("Perlu akses baca PO Fragrance")).toBeNull();
    });
    test("R37: Given the read key and the write key, then Tambah ke PO is enabled and shows no access reason", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]);
        fragranceSuppliers();
        renderFragrance();
        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText(/^Perlu akses/)).toBeNull();
    });
    test("R37: Given a missing access key and the release hint together, then one reason shows: the access reason", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceRead]);
        fragranceSuppliers();
        render(<RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} addBlockedReason="Menunggu rilis (TTD approver)" />, { wrapper });
        await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect(screen.getByText("Perlu akses tulis PO Fragrance")).toBeTruthy();
        expect(screen.queryByText("Menunggu rilis (TTD approver)")).toBeNull();
    });
    test("disables Tambah ke PO with the release hint while the unit is not released (AC46)", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceRead]);
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        render(<RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} addBlockedReason="Menunggu rilis (TTD approver)" />, { wrapper });

        const add = await screen.findByRole("button", { name: "Tambah ke PO Supplier A" });
        expect((add as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Menunggu rilis (TTD approver)")).toBeTruthy();
    });
    test("audit #5: a quantity above the Work Order remainder blocks Tambah ke PO and says why", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={784.74} remainingQty={784.74} uom="KG" open onOpenChange={() => {}} />, { wrapper });

        const button = await screen.findByRole("button", { name: /tambah ke po/i });
        expect(screen.getByText(/Maksimal 784,74 KG/)).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "785.71" } });
        expect(screen.getByText(/melebihi sisa Work Order 784,74 KG/)).toBeTruthy();
        expect(button.hasAttribute("disabled")).toBe(true);
    });

    test("audit review F3: an ordered PO of this month blocks Tambah ke PO and names it (BR-1)", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={6} remainingQty={6} activePo={{ slug: "po-a", po_number: "PO/2026/10/001", status: "ORDERED", supplier_slug: "sup-a" }} open onOpenChange={() => {}} />, { wrapper });

        const button = await screen.findByRole("button", { name: /tambah ke po/i });
        expect(screen.getByText(/sudah ada di PO\/2026\/10\/001 \(ORDERED\)/)).toBeTruthy();
        expect(screen.getByText(/buat PO MANUAL/)).toBeTruthy();
        expect(button.hasAttribute("disabled")).toBe(true);
    });

    test("security: an active PO of an unreadable category shows no number and still blocks", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={6} remainingQty={6} activePo={{ slug: null, po_number: null, status: "DRAFT", supplier_slug: null }} open onOpenChange={() => {}} />, { wrapper });

        const button = await screen.findByRole("button", { name: /tambah ke po/i });
        expect(screen.getByText(/sudah ada di PO kategori lain \(DRAFT\)/)).toBeTruthy();
        expect(button.hasAttribute("disabled")).toBe(true);
    });

    test("audit review F3: an active draft of the same supplier still accepts the rest", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={6} remainingQty={6} activePo={{ slug: "po-a", po_number: null, status: "DRAFT", supplier_slug: "sup-a" }} open onOpenChange={() => {}} />, { wrapper });

        const button = await screen.findByRole("button", { name: /tambah ke po/i });
        expect(button.hasAttribute("disabled")).toBe(false);
    });

    test("audit #5: a 409 allocation overflow shows the server reason, not the generic stale message", async () => {
        const { ApiClientError } = await import("@/lib/api");
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") {
                return Promise.reject(new ApiClientError(409, "Jumlah alokasi melebihi Work Order yang disetujui", { success: false, code: "WORK_ORDER_ALLOCATION_OVERFLOW", message: "Jumlah alokasi melebihi Work Order yang disetujui" }));
            }
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        const { errorAtom } = await import("@/shared/store");
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom)?.message).toContain("melebihi sisa Work Order"));
    });

    test("a stale Work Order conflict refreshes the quotes and blocks Tambah ke PO until they are fresh, then needs a new click", async () => {
        const { ApiClientError } = await import("@/lib/api");
        let supplierCalls = 0;
        let releaseRefresh: (() => void) | undefined;
        const quote = (price: number) => ({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: price, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") {
                supplierCalls += 1;
                if (supplierCalls === 1) return Promise.resolve(quote(1000));
                return new Promise((resolve) => { releaseRefresh = () => resolve(quote(1200)); });
            }
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") {
                return Promise.reject(new ApiClientError(409, "Versi WO berubah", { success: false, code: "STALE_RM_WORK_ORDER" }));
            }
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={11} year={2026} open onOpenChange={() => {}} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));

        expect(await screen.findByText(/Data WO atau harga supplier berubah/)).toBeDefined();
        await waitFor(() => expect(supplierCalls).toBe(2));
        // While the refreshed quotes load, the old confirmation cannot be sent again.
        expect((screen.getByRole("button", { name: /tambah ke po/i }) as HTMLButtonElement).disabled).toBe(true);
        expect(addCalls()).toHaveLength(1);

        releaseRefresh?.();
        await waitFor(() => expect((screen.getByRole("button", { name: /tambah ke po/i }) as HTMLButtonElement).disabled).toBe(false));
        // Nothing was re-sent on its own: the buyer confirms again, explicitly.
        expect(addCalls()).toHaveLength(1);
    });

    test("a failed refresh keeps Tambah ke PO blocked, offers a retry, and recovers when the retry works", async () => {
        const { ApiClientError } = await import("@/lib/api");
        let supplierCalls = 0;
        const quote = (price: number) => ({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: price, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") {
                supplierCalls += 1;
                if (supplierCalls === 1) return Promise.resolve(quote(1000));
                if (supplierCalls === 2) return Promise.reject(new ApiClientError(500, "Gagal"));
                return Promise.resolve(quote(1200));
            }
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.reject(new ApiClientError(409, "Versi WO berubah", { success: false, code: "STALE_RM_WORK_ORDER" }));
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={11} year={2026} open onOpenChange={() => {}} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        // The refetch failed: the old quote is not offered for confirmation, and the existing retry reloads it.
        const retry = await screen.findByRole("button", { name: "Coba lagi" });
        expect(screen.queryByRole("button", { name: /tambah ke po/i })).toBeNull();
        fireEvent.click(retry);
        await waitFor(() => expect((screen.getByRole("button", { name: /tambah ke po supplier a/i }) as HTMLButtonElement).disabled).toBe(false));
        expect(addCalls()).toHaveLength(1);
    });

    test("a failed WO row refresh also blocks it, and its retry is the page's refresh", async () => {
        const { ApiClientError } = await import("@/lib/api");
        const onRefresh = vi.fn();
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.reject(new ApiClientError(409, "Versi WO berubah", { success: false, code: "STALE_RM_WORK_ORDER" }));
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        const ui = (failed: boolean) => <RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={11} year={2026} refreshFailed={failed} onRefresh={onRefresh} open onOpenChange={() => {}} />;
        const view = render(ui(false), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await screen.findByText(/Data WO atau harga supplier berubah/);
        view.rerender(ui(true));
        expect((screen.getByRole("button", { name: /tambah ke po supplier a/i }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    test("without a conflict, a failed background refresh does not block a confirmation", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={11} year={2026} refreshFailed open onOpenChange={() => {}} />, { wrapper });
        expect((await screen.findByRole("button", { name: /tambah ke po/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("a newer quantity or version of the same WO keeps the typed rate, clamps a quantity above the new remainder, and a different WO starts clean (G)", async () => {
        mockCompareData([{ supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: true }]);
        const ui = (over: { qty: number; version: number; wo?: number }) => (
            <RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={over.qty} remainingQty={over.qty} workOrderId={over.wo ?? 7} workOrderVersion={over.version} month={11} year={2026} open onOpenChange={() => {}} />
        );
        const view = render(ui({ qty: 10, version: 1 }), { wrapper });
        const rate = () => screen.getByRole("spinbutton", { name: "Kurs kesepakatan USD" }) as HTMLInputElement;
        await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
        fireEvent.change(rate(), { target: { value: "15900" } });
        fireEvent.change(screen.getByLabelText("Qty"), { target: { value: "8" } });
        view.rerender(ui({ qty: 6, version: 2 }));
        expect(rate().value).toBe("15900");
        expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("6");
        view.rerender(ui({ qty: 20, version: 3 }));
        expect(rate().value).toBe("15900");
        expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("6");
        view.rerender(ui({ qty: 20, version: 1, wo: 8 }));
        await waitFor(() => expect(rate().value).not.toBe("15900"));
        expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("20");
    });

    test("after a conflict, a changed confirmation uses the new version and a new key, and the same payload keeps its key (D)", async () => {
        const { ApiClientError } = await import("@/lib/api");
        let attempts = 0;
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") {
                attempts += 1;
                if (attempts === 1) return Promise.reject(new ApiClientError(409, "Versi WO berubah", { success: false, code: "STALE_RM_WORK_ORDER" }));
                if (attempts === 2) return Promise.reject(new ApiClientError(500, "Gagal"));
                return Promise.resolve(fullDraftPoFixture);
            }
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        const ui = (version: number, qty: number) => <RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={qty} remainingQty={qty} workOrderId={7} workOrderVersion={version} month={11} year={2026} open onOpenChange={() => {}} />;
        const view = render(ui(1, 10), { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(1));
        await screen.findByText(/Data WO atau harga supplier berubah/);
        view.rerender(ui(2, 10));
        await waitFor(() => expect((screen.getByRole("button", { name: /tambah ke po supplier a/i }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: /tambah ke po supplier a/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(2));
        // The same payload after an unknown response replays with its own key: "Kirim Ulang" (P1-R1-F4).
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(addCalls()).toHaveLength(3));
        const sent = addCalls().map(([, options]) => (options as { json: { idempotency_key: string; expected_work_order_version: number; qty: number } }).json);
        expect(sent[0]).toMatchObject({ expected_work_order_version: 1, qty: 10 });
        expect(sent[1]).toMatchObject({ expected_work_order_version: 2, qty: 10 });
        expect(sent[1]?.idempotency_key).not.toBe(sent[0]?.idempotency_key);
        expect(sent[2]?.idempotency_key).toBe(sent[1]?.idempotency_key);
    });

    test("a reader without the draft capability still compares suppliers, but cannot add: disabled with the write reason (G, R37)", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} canDraft={false} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText("Supplier A")).toBeDefined();
        expect((screen.getByRole("button", { name: "Tambah ke PO Supplier A" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Perlu akses tulis PO Lokal")).toBeTruthy();
    });

    test("the Work Order refresh from the page also blocks Tambah ke PO", async () => {
        mockCompareData([{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true }]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} remainingQty={10} workOrderId={7} workOrderVersion={1} month={11} year={2026} refreshing open onOpenChange={() => {}} />, { wrapper });
        const button = await screen.findByRole("button", { name: /tambah ke po/i });
        expect((button as HTMLButtonElement).disabled).toBe(true);
    });

    test("links the created draft when the user can read POs", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceRead]);
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.resolve(fullDraftPoFixture);
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        render(<RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));

        await waitFor(() => {
            const message = getDefaultStore().get(notificationAtom).message;
            expect(isValidElement(message)).toBe(true);
            expect(message).toMatchObject({ props: { to: "/purchase/po/$slug", params: { slug: fullDraftPoFixture.slug } } });
        });
    });
    test("fragrance mode adds through the scoped action without PO list/detail", async () => {
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.resolve(fullDraftPoFixture);
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        render(<RmSupplierCompareDialog scope="FRAGRANCE" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.fragranceWrite} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance/00000000-0000-4000-8000-726d2d610000/add-to-draft", expect.objectContaining({ method: "POST" })));
        expect(apiFetchMock.mock.calls.some(([path]) => path === "/purchase/po")).toBe(false);
        expect(apiFetchMock.mock.calls.some(([path]) => path === "/purchase/po/po-existing")).toBe(false);
    });
    test("renders suppliers sorted by price with a preferred badge", async () => {
        mockCompareData([
            { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1500, min_buy: 20, lead_time: 10, is_preferred: true, merge_draft: null },
            { supplier_slug: "sup-b", supplier_code: "SUP-B", supplier_name: "Supplier B", currency: "IDR", unit_price: 1200, min_buy: 5, lead_time: 3, is_preferred: false, merge_draft: null },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        const rows = await screen.findAllByRole("row");
        expect(rows[1]?.textContent).toContain("Supplier B");
        expect(rows[2]?.textContent).toContain("Supplier A");
        expect(screen.getByText("Utama")).toBeDefined();
    });

    test("renders empty state when the RM has no suppliers", async () => {
        mockCompareData([]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText(/belum ada supplier/i)).toBeDefined();
    });

    test("shows original and IDR unit and quantity totals for a foreign supplier", async () => {
        mockCompareData([
            { supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false, merge_draft: null },
        ]);

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

        expect(await screen.findByText("$5,00 USD")).toBeDefined();
        expect(screen.getByText("$50,00")).toBeDefined();
        expect(screen.getByText("≈ Rp80.000")).toBeDefined();
        expect(screen.getByText("≈ Rp800.000")).toBeDefined();
        expect(screen.getByRole("button", { name: /tambah ke po/i })).not.toHaveProperty("disabled", true);
    });

    test("sub-rupiah unit price is shown with decimals instead of Rp0", async () => {
        mockCompareData([
            { supplier_slug: "sup-ml", supplier_code: "SUP-ML", supplier_name: "Supplier ML", currency: "IDR", unit_price: 0.09, min_buy: null, lead_time: null, is_preferred: true, merge_draft: null },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={150_000} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText("Rp0,09")).toBeDefined();
        expect(screen.getByText("Rp13.500")).toBeDefined();
    });

    test("keeps a stale rate usable and labels its freshness", async () => {
        mockCompareData(
            [{ supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false, merge_draft: null }],
            { ...currentRates, stale: true },
        );

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

        expect(await screen.findByText(/kurs terakhir diperbarui/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /tambah ke po/i })).not.toHaveProperty("disabled", true);
    });

    test("a negotiated USD rate drives the IDR estimate and is sent with Tambah ke PO", async () => {
        mockCompareData([
            { supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });
        const rate = await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
        await waitFor(() => expect((rate as HTMLInputElement).value).toBe("16000"));
        fireEvent.change(rate, { target: { value: "15800" } });
        expect(await screen.findByText("≈ Rp790.000")).toBeDefined();

        apiFetchMock.mockImplementationOnce(() => Promise.resolve(fullDraftPoFixture));
        fireEvent.click(screen.getByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft",
            expect.objectContaining({ json: expect.objectContaining({ currency: "USD", exchange_rate: 15800 }) }),
        ));
    });

    test("each merging supplier row names its draft and rate; the shared input stays for new drafts (Codex r1 B-F2)", async () => {
        mockCompareData([
            { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: true,
                merge_draft: { slug: "po-draft-a", exchange_rate: 15500 } },
            { supplier_slug: "sup-b", supplier_code: "SUP-B", supplier_name: "Supplier B", currency: "USD", unit_price: 6, min_buy: null, lead_time: null, is_preferred: false },
            { supplier_slug: "sup-c", supplier_code: "SUP-C", supplier_name: "Supplier C", currency: "USD", unit_price: 7, min_buy: null, lead_time: null, is_preferred: false,
                merge_draft: { slug: "po-draft-c", exchange_rate: 15900 } },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText("Masuk ke draft po-draft-a · kurs draft 15.500")).toBeDefined();
        expect(screen.getByText("Masuk ke draft po-draft-c · kurs draft 15.900")).toBeDefined();
        // A: 10 × 5 × 15.500; B (new draft) uses the shared input (master 16.000): 10 × 6 × 16.000.
        expect(screen.getByText("≈ Rp775.000")).toBeDefined();
        expect(screen.getByText("≈ Rp960.000")).toBeDefined();
        const shared = screen.getByRole("spinbutton", { name: "Kurs kesepakatan USD" }) as HTMLInputElement;
        expect([shared.disabled, shared.value]).toEqual([false, "16000"]);
    });

    test("Tambah ke PO dates a default rate by its source and a typed one by today, with one key per dialog open (Codex r1 B-F3, A-F3)", async () => {
        mockCompareData([
            { supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: true },
        ]);
        const lockedRate = { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") };
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}}
            estimate={{ unit_price: 5, currency: "USD", supplier_name: "Supplier USD", lockedRate }} />, { wrapper });
        const shared = await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
        await waitFor(() => expect((shared as HTMLInputElement).value).toBe("15000"));

        apiFetchMock.mockImplementationOnce(() => Promise.reject(new Error("network")));
        fireEvent.click(screen.getByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft", expect.anything()));
        const firstBody = (addCalls().at(-1)?.[1] as { json: { exchange_rate: number; exchange_rate_date: Date | string; idempotency_key: string } }).json;
        expect([firstBody.exchange_rate, new Date(firstBody.exchange_rate_date).toISOString()]).toEqual([15000, "2026-10-09T01:00:00.000Z"]);
        expect(firstBody.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);

        // "Kirim Ulang" sends the same payload with the same key, so the server can replay it (P1-R1-F4).
        apiFetchMock.mockImplementationOnce(() => Promise.resolve(fullDraftPoFixture));
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"))).toHaveLength(2));
        const retryBody = (addCalls().at(-1)?.[1] as { json: { idempotency_key: string } }).json;
        expect(retryBody.idempotency_key).toBe(firstBody.idempotency_key);
    });

    test("a retry after a lost response keeps the payload and key for a typed rate and a merge, even as time moves (Codex r2 B-F1)", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-10-23T08:00:00.000Z") });
        try {
            mockCompareData([
                { supplier_slug: "sup-new", supplier_code: "SUP-N", supplier_name: "Supplier Baru", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: true },
                { supplier_slug: "sup-merge", supplier_code: "SUP-M", supplier_name: "Supplier Merge", currency: "USD", unit_price: 6, min_buy: null, lead_time: null, is_preferred: false,
                    merge_draft: { slug: "po-draft-m", exchange_rate: 15500 } },
            ]);
            render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });
            const shared = await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
            await waitFor(() => expect((shared as HTMLInputElement).value).toBe("16000"));
            fireEvent.change(shared, { target: { value: "15800" } });

            for (const name of ["Tambah ke PO Supplier Baru", "Tambah ke PO Supplier Merge"]) {
                const before = addCalls().length;
                apiFetchMock.mockImplementationOnce(() => Promise.reject(new Error("network")));
                fireEvent.click(screen.getByRole("button", { name }));
                await waitFor(() => expect(addCalls()).toHaveLength(before + 1));
                const first = (addCalls().at(-1)?.[1] as { json: Record<string, unknown> }).json;
                vi.advanceTimersByTime(90_000);
                apiFetchMock.mockImplementationOnce(() => Promise.resolve(fullDraftPoFixture));
                fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
                await waitFor(() => expect(addCalls()).toHaveLength(before + 2));
                const retry = (addCalls().at(-1)?.[1] as { json: Record<string, unknown> }).json;
                expect(JSON.stringify(retry)).toBe(JSON.stringify(first));
            }
        } finally {
            vi.useRealTimers();
        }
    });

    test("a typed rate is dated today and changes the key", async () => {
        mockCompareData([
            { supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: true },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });
        const shared = await screen.findByRole("spinbutton", { name: "Kurs kesepakatan USD" });
        await waitFor(() => expect((shared as HTMLInputElement).value).toBe("16000"));
        // A refused add (a confirmed failure) frees the slot, so a changed payload may follow with a new key.
        apiFetchMock.mockImplementationOnce(() => Promise.reject(new ApiClientError(400, "Kurs tidak valid", { code: "VALIDATION_ERROR" })));
        fireEvent.click(screen.getByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"))).toHaveLength(1));
        const first = (addCalls().at(-1)?.[1] as { json: { exchange_rate_date: Date | string; idempotency_key: string } }).json;
        expect(new Date(first.exchange_rate_date).toISOString()).toBe("2026-08-15T00:00:00.000Z");

        fireEvent.change(shared, { target: { value: "15800" } });
        apiFetchMock.mockImplementationOnce(() => Promise.resolve(fullDraftPoFixture));
        await waitFor(() => expect(screen.getByRole("button", { name: /tambah ke po/i })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"))).toHaveLength(2));
        const second = (addCalls().at(-1)?.[1] as { json: { exchange_rate_date: Date | string; idempotency_key: string } }).json;
        expect(new Date(second.exchange_rate_date).toDateString()).toBe(new Date().toDateString());
        expect(second.idempotency_key).not.toBe(first.idempotency_key);
    });

    test("a typed rate enables foreign Tambah ke PO when the master rate is unavailable", async () => {
        mockCompareData(
            [{ supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false }],
            new Error("rate service unavailable"),
        );
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });
        const add = await screen.findByRole("button", { name: /tambah ke po/i });
        await waitFor(() => expect(add).toHaveProperty("disabled", true));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurs kesepakatan USD" }), { target: { value: "15900" } });
        expect(add).toHaveProperty("disabled", false);
    });

    test("disables foreign Tambah ke PO when its exchange rate is unavailable", async () => {
        mockCompareData(
            [{ supplier_slug: "sup-usd", supplier_code: "SUP-USD", supplier_name: "Supplier USD", currency: "USD", unit_price: 5, min_buy: null, lead_time: null, is_preferred: false, merge_draft: null }],
            new Error("rate service unavailable"),
        );

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open onOpenChange={() => {}} />, { wrapper });

        expect(await screen.findByText("Kurs tidak tersedia. Isi kurs kesepakatan.")).toBeDefined();
        expect(screen.getByRole("button", { name: /tambah ke po/i })).toHaveProperty("disabled", true);
    });

    test("shows IDR original price and total for an IDR supplier", async () => {
        mockCompareData([
            { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null },
        ]);

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} />, { wrapper });

        expect(await screen.findByText("Rp1.000")).toBeDefined();
        expect(screen.getByText("Rp30.000")).toBeDefined();
        expect(screen.getByRole("button", { name: /tambah ke po/i })).not.toHaveProperty("disabled", true);
    });

    test("labels Tambah ke PO with the supplier name", async () => {
        mockCompareData([
            { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null },
        ]);
        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" })).toBeDefined();
    });

    test("Tambah ke PO uses the edited quantity", async () => {
        apiFetchMock
            .mockResolvedValueOnce({
                ...A_FIELDS,
                suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }],
            })
            .mockResolvedValueOnce(currentRates)
            .mockResolvedValueOnce(fullDraftPoFixture);

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText("Rp1.000")).toBeDefined();
        expect(screen.getByText("Rp30.000")).toBeDefined();

        const qtyInput = await screen.findByRole("spinbutton", { name: /qty/i });
        fireEvent.change(qtyInput, { target: { value: "45" } });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));

        // Sequence: suppliers (1), exchange rates (2), scoped add-to-draft (3).
        await waitFor(() => expect(apiFetchMock.mock.calls.length).toBeGreaterThanOrEqual(3));
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft",
            expect.objectContaining({
                method: "POST",
                json: expect.objectContaining({
                    qty: 45,
                }),
            }),
        );
    });

    test("closes after Tambah ke PO succeeds", async () => {
        const onOpenChange = vi.fn();
        apiFetchMock
            .mockResolvedValueOnce({
                ...A_FIELDS,
                suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }],
            })
            .mockResolvedValueOnce(currentRates)
            .mockResolvedValueOnce(fullDraftPoFixture);

        render(<RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={30} open onOpenChange={onOpenChange} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("a success renews the key in the same open, and a reopen renews it again (FS10)", async () => {
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.resolve(fullDraftPoFixture);
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        const onOpenChange = vi.fn();
        const dialog = (open: boolean) => <RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open={open} onOpenChange={onOpenChange} />;
        const { rerender } = render(dialog(true), { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        // The open prop stays true (onOpenChange is a mock), so this add runs in the same open and isolates the onSuccess reset.
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(2));
        rerender(dialog(false));
        rerender(dialog(true));
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(3));

        const [first, second, third] = addCalls().map(([, options]) => (options as { json: { idempotency_key: string; qty: number } }).json);
        expect(second?.qty).toBe(first?.qty);
        expect(third?.qty).toBe(first?.qty);
        for (const call of [first, second, third]) expect(call?.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        expect(second?.idempotency_key).not.toBe(first?.idempotency_key);
        expect(third?.idempotency_key).not.toBe(second?.idempotency_key);
    });

    test("a refused add (a confirmed failure), a close, and a reopen send the same payload with a new key (FS10)", async () => {
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/suppliers") return Promise.resolve({ ...A_FIELDS, suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            if (path === "/master/exchange-rates") return Promise.resolve(currentRates);
            if (path === "/purchase/po/candidates/general/local/00000000-0000-4000-8000-726d2d610000/add-to-draft") return Promise.reject(new ApiClientError(400, "Qty tidak valid", { code: "VALIDATION_ERROR" }));
            return Promise.reject(new Error(`Unexpected request: ${path}`));
        });
        const dialog = (open: boolean) => <RmSupplierCompareDialog itemId={ITEM_ID} defaultQty={10} open={open} onOpenChange={() => {}} />;
        const { rerender } = render(dialog(true), { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(1));
        await waitFor(() => expect(screen.getByRole("button", { name: /tambah ke po/i })).toHaveProperty("disabled", false));
        rerender(dialog(false));
        rerender(dialog(true));
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(addCalls()).toHaveLength(2));

        const [first, second] = addCalls().map(([, options]) => (options as { json: { idempotency_key: string } }).json);
        const { idempotency_key: firstKey, ...firstPayload } = first ?? { idempotency_key: "" };
        const { idempotency_key: secondKey, ...secondPayload } = second ?? { idempotency_key: "" };
        expect(secondPayload).toEqual(firstPayload);
        expect(secondKey).not.toBe(firstKey);
    });
});
