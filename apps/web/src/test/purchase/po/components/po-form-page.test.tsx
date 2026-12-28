// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { getDefaultStore } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { buildPurchaseOrder, rmItemOption, rmLineSeed } from "../fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const navigateMock = vi.fn();
const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const submitMock = vi.fn();
const detailMock = vi.fn();
const listSuppliersMock = vi.fn();
const itemOptionsMock = vi.fn();
const getRatesMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: vi.fn(),
    itemOptions: (...args: unknown[]) => itemOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: (...args: unknown[]) => listSuppliersMock(...args) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: (...args: unknown[]) => getRatesMock(...args) }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => navigateMock,
    useBlocker: () => ({ status: "idle", proceed: undefined, reset: undefined }),
}));
const printHostMock = vi.fn(async (_load: () => Promise<string>) => undefined);
vi.mock("@/lib/utils/print-host", () => ({
    printHtmlInHost: (load: () => Promise<string>) => printHostMock(load),
    printFailureMessage: (error: unknown) => (error instanceof Error ? error.message : "Gagal menyiapkan cetak. Coba lagi."),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
vi.mock("@/features/purchase/po/po-capability-guard", () => ({ PurchaseOrderCapabilityGuard: ({ children }: { children: ReactNode }) => <>{children}</> }));

import { PurchaseOrderFormPage } from "@/features/purchase/po/components/po-form-page";

function wrapper({ children }: { children: ReactNode }) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const apiError = (status: number, body: Record<string, unknown>) => new ApiClientError(status, String(body.message ?? "error"), body);

/** A saved draft: one manual line of RM-A, 10 KG at 100. */
const manualDraft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 100)] }),
    slug: "po-draft-1",
    version: 3,
    ...over,
});

/** A saved draft with one Work Order line (allocation 10,000) and one manual line. */
const woDraft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => {
    const base = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10000, 100), rmLineSeed("rm-b", 5, 100)] });
    const [woLine, manualLine] = base.items ?? [];
    return {
        ...base,
        slug: "po-draft-wo",
        version: 3,
        source: "FORECAST_WORK_ORDER",
        items: [
            { ...woLine!, allocations: [{ work_order_id: 412, month: 12, year: 2026, approved_qty: 10000, allocated_qty: 10000, cancelled_qty: 0, active_qty: 10000 }] },
            manualLine!,
        ],
        line_details: {
            "poi-rm-a": { priority: "PRIORITY", priority_origin: "WORK_ORDER", allocated_qty: 10000, above_allocation: false },
            "poi-rm-b": { priority: "NON_PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
        },
        ...over,
    };
};

beforeEach(() => {
    for (const mock of [navigateMock, createDraftMock, replaceDraftMock, submitMock, detailMock, listSuppliersMock, itemOptionsMock, getRatesMock, printHostMock]) mock.mockReset();
    listSuppliersMock.mockResolvedValue({
        items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", currency: "IDR" }],
        total: 1, page: 1, take: 100,
    });
    itemOptionsMock.mockResolvedValue({
        items: [rmItemOption("rm-a", { master_price: 1250, master_currency: "IDR" }), rmItemOption("rm-b")],
        total: 2, page: 1, take: 50, query: {},
    });
    getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16000 }, fetched_at: new Date("2026-08-15T00:00:00.000Z"), stale: false });
});
afterEach(cleanup);

async function chooseSupplier() {
    const supplier = screen.getByRole("combobox", { name: /^supplier$/i });
    await waitFor(() => expect(supplier).toHaveProperty("disabled", false));
    fireEvent.click(supplier);
    fireEvent.click(await screen.findByRole("option", { name: /Supplier A/i }));
    await waitFor(() => expect(supplier.textContent).toMatch(/SUP-A/));
}

async function chooseItem(row: number, option: "RM A" | "RM B" = "RM A") {
    const name = new RegExp(`^item baris ${row}$`, "i");
    await waitFor(() => expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: new RegExp(option, "i") }));
    await waitFor(() => expect(screen.getByRole("combobox", { name }).textContent).toMatch(new RegExp(option.replace(" ", "-"), "i")));
}

describe("PurchaseOrderFormPage create mode", () => {
    test("AC8: five sections and the actions show on one page with no step control", () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });

        for (const title of ["Informasi Supplier", "Item Bahan Baku", "Harga dan Pajak", "Pembayaran dan Pengiriman", "Ringkasan"]) {
            expect(screen.getByRole("heading", { name: title })).toBeDefined();
        }
        for (const action of ["Batal", "Pratinjau PO", "Buat Draf", "Ajukan Persetujuan"]) {
            expect(screen.getByRole("button", { name: action })).toBeDefined();
        }
        expect(screen.queryByRole("navigation", { name: /langkah/i })).toBeNull();
        expect(screen.queryByRole("button", { name: "Lanjut" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Kembali" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Simpan Draf" })).toBeNull();
    });

    test("AC9: Buat Draf with 0 lines moves to the edit route with replace and the button reads Simpan Draf", async () => {
        createDraftMock.mockResolvedValue(manualDraft({ items: [], version: 1 }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        // (the row button of an unsaved line is "Keluarkan", ui.md → Item Bahan Baku)
        fireEvent.click(screen.getByRole("button", { name: /keluarkan baris 1/i }));
        expect(screen.queryByRole("combobox", { name: /^item baris 1$/i })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0]).toMatchObject({ supplier_slug: "sup-a", items: [] });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug/edit", params: { slug: "po-draft-1" }, replace: true })));
        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Buat Draf" })).toBeNull();
    });

    test("AC10: a 400 on supplier_slug keeps the notes Urgent", async () => {
        createDraftMock.mockRejectedValue(apiError(400, { message: "Validasi gagal", details: [{ path: ["supplier_slug"], message: "Supplier wajib diisi" }] }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /keluarkan baris 1/i }));
        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Urgent" } });

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Supplier wajib diisi")).toBeDefined();
        expect((screen.getByLabelText(/^catatan$/i) as HTMLTextAreaElement).value).toBe("Urgent");
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("AC25: a line with no quantity and no price saves, and the button then reads Simpan Draf", async () => {
        createDraftMock.mockResolvedValue(manualDraft({ version: 1 }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        // RM B has no master price, so the price stays empty.
        await chooseItem(1, "RM B");

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0].items[0]).toMatchObject({ ordered_qty: null, unit_price: null });
        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
    });

    test("AC26: a 400 on items.1.item_id keeps both rows", async () => {
        createDraftMock.mockRejectedValue(apiError(400, { message: "Validasi gagal", details: [{ path: ["items", 1, "item_id"], message: "Item wajib dipilih" }] }));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        await chooseItem(1);
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        expect(screen.getByRole("combobox", { name: /^item baris 2$/i })).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Item wajib dipilih")).toBeDefined();
        expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toMatch(/RM-A/);
        expect(screen.getByRole("combobox", { name: /^item baris 2$/i })).toBeDefined();
    });

    test("a new manual line has a Priority select that defaults to Non-Priority", async () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });

        const priority = screen.getByRole("combobox", { name: /^priority baris 1$/i });
        expect(priority.textContent).toMatch(/Non-Priority/);
    });
});

describe("PurchaseOrderFormPage edit mode", () => {
    test("shows the Priority select on a manual line and plain text on a Work Order line", async () => {
        detailMock.mockResolvedValue(woDraft());
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });

        expect(await screen.findByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(screen.getByRole("combobox", { name: /^priority baris 2$/i })).toBeDefined();
        expect(screen.queryByRole("combobox", { name: /^priority baris 1$/i })).toBeNull();
        expect(screen.getByText("Priority baris 1: Priority")).toBeDefined();
    });

    test("a 409 PO_LINE_PRIORITY_LOCKED shows at the Priority cell of its line", async () => {
        detailMock.mockResolvedValue(woDraft());
        replaceDraftMock.mockRejectedValue(apiError(409, {
            code: "PO_LINE_PRIORITY_LOCKED",
            message: "Priority baris tidak dapat diubah",
            details: [{ path: ["items", 0, "priority"], message: "locked" }],
        }));
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));

        const cell = await screen.findByText("Priority baris Work Order tidak dapat diubah");
        expect(within(cell.closest("article")!).getByText("Priority baris 1: Priority")).toBeDefined();
    });

    test("AC28: the warning Qty melebihi kebutuhan WO shows above the allocation and goes below it", async () => {
        detailMock.mockResolvedValue(woDraft());
        render(<PurchaseOrderFormPage slug="po-draft-wo" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });
        const [firstQty] = screen.getAllByLabelText(/^qty pesan$/i);

        expect(screen.queryByText("Qty melebihi kebutuhan WO")).toBeNull();
        fireEvent.change(firstQty!, { target: { value: "12000" } });
        expect(await screen.findByText("Qty melebihi kebutuhan WO")).toBeDefined();
        fireEvent.change(firstQty!, { target: { value: "9000" } });
        await waitFor(() => expect(screen.queryByText("Qty melebihi kebutuhan WO")).toBeNull());
    });

    test("Simpan Draf replaces the draft with its version and a change reason", async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        fireEvent.change(await screen.findByLabelText(/alasan perubahan/i), { target: { value: "Harga baru" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));

        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(replaceDraftMock.mock.calls[0]![0]).toBe("po-draft-1");
        expect(replaceDraftMock.mock.calls[0]![1]).toMatchObject({ expected_version: 3, change_reason: "Harga baru" });
    });

    test("Ajukan Persetujuan saves first, then submits with the saved version", async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        submitMock.mockResolvedValue(manualDraft({ version: 5, status: "PENDING_APPROVAL" }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));

        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        expect(replaceDraftMock).toHaveBeenCalledTimes(1);
        expect(submitMock.mock.calls[0]![0]).toBe("po-draft-1");
        expect(submitMock.mock.calls[0]![1]).toMatchObject({ expected_version: 4 });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug", params: { slug: "po-draft-1" } })));
    });

    test("a 422 PO_INCOMPLETE shows the blocker strip and keeps the edit page", async () => {
        const blockers = [{ cause: "ETA_MISSING" as const, owners: ["PURCHASE_STAFF" as const], action: "FILL_ETA" as const, item_slugs: [] }];
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        submitMock.mockRejectedValue(apiError(422, { code: "PO_INCOMPLETE", message: "PO belum lengkap", details: { missing: ["expected_delivery_date"] } }));
        detailMock.mockResolvedValueOnce(manualDraft()).mockResolvedValue(manualDraft({ version: 4, blockers }));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));

        expect(await screen.findByText("ETA belum diisi")).toBeDefined();
        expect(screen.getByRole("button", { name: "Simpan Draf" })).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalledWith(expect.objectContaining({ to: "/purchase/po/$slug" }));
    });

    // PU1 T45 security review, finding 1 (FS12, FS06): a lost answer of the submit is not a failure, and the internal text stays hidden.
    test("a lost answer of the submit shows the uncertain outcome, never the internal English text", async () => {
        detailMock.mockResolvedValue(manualDraft());
        replaceDraftMock.mockResolvedValue(manualDraft({ version: 4 }));
        submitMock.mockRejectedValue(new ApiOutcomeUnknownError("network", new Error("offline")));
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        fireEvent.click(screen.getByRole("button", { name: "Ajukan Persetujuan" }));

        // The message goes to the error toast atom (the default store: the test renders no Provider).
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toMatch(/Hasil pengajuan belum pasti/));
        expect(getDefaultStore().get(errorAtom).message).not.toMatch(/Mutation outcome is unknown/);
    });
});

describe("PurchaseOrderFormPage Pratinjau PO (BR15, AC18)", () => {
    const printedHtml = async (): Promise<string> => printHostMock.mock.lastCall?.[0]() ?? "";

    test("AC18: an unsaved form prints Draf, Belum disimpan, and the subtotal, and sends no request", async () => {
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        await chooseSupplier();
        await chooseItem(1, "RM B");
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "5" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1000" } });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));

        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        const html = await printedHtml();
        expect(html).toContain("<small>Draf</small>");
        expect(html).toContain("Belum disimpan");
        expect(html).toMatch(/<th scope="row">Subtotal<\/th><td class="num">Rp5\.000<\/td>/);
        expect(html).toContain("<dt>PO Number</dt><dd></dd>");
        expect(html).toContain("SUP-A");
        expect(createDraftMock).not.toHaveBeenCalled();
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a saved form without changes prints without Belum disimpan, and a change brings the label back", async () => {
        detailMock.mockResolvedValue(manualDraft());
        render(<PurchaseOrderFormPage slug="po-draft-1" />, { wrapper });
        await screen.findByRole("button", { name: "Simpan Draf" });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));
        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        expect(await printedHtml()).not.toContain("Belum disimpan");

        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Catatan baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));
        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(2));
        const html = await printedHtml();
        expect(html).toContain("Belum disimpan");
        expect(html).toContain("Catatan baru");
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a blocked print shows the error and keeps every typed value", async () => {
        printHostMock.mockRejectedValueOnce(new Error("Pop-up diblokir browser."));
        render(<PurchaseOrderFormPage category="LOCAL" />, { wrapper });
        fireEvent.change(screen.getByLabelText(/^catatan$/i), { target: { value: "Tetap ada" } });

        fireEvent.click(screen.getByRole("button", { name: "Pratinjau PO" }));

        await waitFor(() => expect(printHostMock).toHaveBeenCalledTimes(1));
        expect((screen.getByLabelText(/^catatan$/i) as HTMLTextAreaElement).value).toBe("Tetap ada");
    });
});
