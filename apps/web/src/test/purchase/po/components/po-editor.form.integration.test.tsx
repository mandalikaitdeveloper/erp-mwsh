// @vitest-environment jsdom
// Integration proof of the one-page editor (FQ03): this file mocks the SERVICES below the hooks on purpose, so the real editor hooks,
// the real line editors and the real form run, and what reaches the service is the payload and version the server would see.
// It carries the editor rules of the removed wizard integration test (N10): save, stale version, server error mapping.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, rmItemOption, rmLineSeed } from "../fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const detailMock = vi.fn();
const listSuppliersMock = vi.fn();
const itemOptionsMock = vi.fn();
const getRatesMock = vi.fn();
const setAtomMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: vi.fn(),
    itemOptions: (...args: unknown[]) => itemOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: (...args: unknown[]) => listSuppliersMock(...args) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: (...args: unknown[]) => getRatesMock(...args) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const dirtyChange = vi.fn();
const saved = vi.fn();
const renderEditor = (initial?: ResponsePurchaseOrderDTO) =>
    render(<PurchaseOrderEditor initial={initial} category="LOCAL" onDirtyChange={dirtyChange} onSaved={saved} />, { wrapper });

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}) => ({
    ...buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1250)] }),
    slug: "po-edit", version: 1, ...over,
}) as ResponsePurchaseOrderDTO;

beforeEach(() => {
    for (const mock of [createDraftMock, replaceDraftMock, detailMock, listSuppliersMock, itemOptionsMock, getRatesMock, setAtomMock, dirtyChange, saved]) mock.mockReset();
    listSuppliersMock.mockResolvedValue({
        items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", currency: "IDR" }],
        total: 1, page: 1, take: 50, query: {},
    });
    itemOptionsMock.mockResolvedValue({
        items: [rmItemOption("rm-a", { master_price: 1250, master_currency: "IDR" }), rmItemOption("rm-b", { master_price: 2400, master_currency: "IDR" })],
        total: 2, page: 1, take: 50, query: {},
    });
    getRatesMock.mockResolvedValue({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: { USD: 16000 }, fetched_at: new Date("2026-08-15T00:00:00.000Z"), stale: false });
});

const pick = async (name: RegExp, option: RegExp) => {
    await waitFor(() => expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: option }));
};

describe("PurchaseOrderEditor as one page", () => {
    test("saves a draft with its version and hands the saved draft to onSaved", async () => {
        replaceDraftMock.mockResolvedValueOnce(draft({ version: 2 }));
        renderEditor(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect((replaceDraftMock.mock.calls[0] as [string, { expected_version: number }])[1].expected_version).toBe(1);
        await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ slug: "po-edit", version: 2 }), false));
    });

    test("reports a dirty form so the page can warn before leaving, and a save clears it", async () => {
        replaceDraftMock.mockResolvedValueOnce(draft({ version: 2, notes: "x" }));
        renderEditor(draft());
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "x" } });
        await waitFor(() => expect(dirtyChange).toHaveBeenLastCalledWith(true));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(dirtyChange).toHaveBeenLastCalledWith(false));
    });

    test("a duplicate item-and-unit error on line 2 clears when line 1 changes its item (form-level issue)", async () => {
        const duplicateMessage = "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO";
        const initial = draft({
            ...buildPurchaseOrder({ itemLines: [{ ...rmLineSeed("rm-a", 10, 1250), slug: "poi-1" }, { ...rmLineSeed("rm-a", 5, 1250), slug: "poi-2" }] }),
            slug: "po-edit", version: 1,
        } as Partial<ResponsePurchaseOrderDTO>);
        renderEditor(initial);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        expect(await screen.findByText(duplicateMessage)).toBeDefined();
        expect(replaceDraftMock).not.toHaveBeenCalled();

        await pick(/^item baris 1$/i, /RM B/i);
        await waitFor(() => expect(screen.queryByText(duplicateMessage)).toBeNull());
    });

    test("a server completeness gap shows its message at the field (AC27)", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(422, "PO belum lengkap", { success: false, code: "PO_INCOMPLETE", details: { missing: ["expected_delivery_date"] } }));
        renderEditor(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        expect((await screen.findAllByText("Tanggal kirim wajib diisi")).length).toBeGreaterThan(0);
    });

    test("a client validation error shows at its field and sends no request", async () => {
        renderEditor(draft({ currency: "USD", exchange_rate: 16000, exchange_rate_date: null, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A", currency: "USD" } }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        expect((await screen.findAllByText("Tanggal kurs wajib diisi untuk supplier non-IDR")).length).toBeGreaterThan(0);
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a mapped server 400 on a line field keeps the values and shows the server message", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Tidak valid", { success: false, details: [{ path: ["items", 0, "unit_price"], message: "Harga dari server tidak valid" }] }));
        renderEditor(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        expect((await screen.findAllByText("Harga dari server tidak valid")).length).toBeGreaterThan(0);
        expect((screen.getAllByLabelText(/harga \/ kg/i)[0] as HTMLInputElement).value).toBe("1250");
    });

    test("a mapped server 422 on a header field shows its message", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(422, "Tidak valid", { success: false, details: [{ path: ["expected_delivery_date"], message: "Perkiraan pengiriman tidak valid" }] }));
        renderEditor(draft());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        expect((await screen.findAllByText("Perkiraan pengiriman tidak valid")).length).toBeGreaterThan(0);
    });

    test("a manual draft saves through createDraft with the entered payload and one key (D)", async () => {
        createDraftMock.mockResolvedValue(draft({ slug: "po-manual" }));
        renderEditor();
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
        await pick(/^supplier$/i, /Supplier A/i);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Item" }));
        await waitFor(() => expect(itemOptionsMock).toHaveBeenCalled());
        await pick(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const body = createDraftMock.mock.calls[0]?.[0] as { supplier_slug: string; items: { item_id: string; unit_id: number; ordered_qty: number; unit_price: number }[]; idempotency_key: string };
        expect(body.supplier_slug).toBe("sup-a");
        expect(body.items).toHaveLength(1);
        expect(body.items[0]).toMatchObject({ item_id: rmItemOption("rm-a").item_id, unit_id: rmItemOption("rm-a").unit.id, ordered_qty: 10, unit_price: 1250 });
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        // AC2: a manual draft is saved with no charge and no term.
        expect(body).toMatchObject({ charges: [], payment_terms: [] });
        await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ slug: "po-manual" }), true));
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });
});

// BB74 (QA): a replace 409 that is not a version conflict shows its own message and keeps the typed values (BR8).
describe("other 409 on a saved draft", () => {
    test("WORK_ORDER_ALLOCATION_OVERFLOW shows its message, not the stale-draft notice", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Jumlah alokasi melebihi Work Order yang disetujui", { code: "WORK_ORDER_ALLOCATION_OVERFLOW" }));
        renderEditor(draft());
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: expect.stringContaining("Alokasi melebihi sisa Work Order") }));
        expect(screen.queryByText(/Draft sudah diubah orang lain/)).toBeNull();
        expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
        expect((screen.getByLabelText("Catatan") as HTMLTextAreaElement).value).toBe("Catatan saya");
        expect((screen.getByRole("button", { name: "Simpan Draf" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("an unknown 409 code shows the server message and no notice", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Draf bentrok dengan data lain", { code: "SOME_OTHER_CONFLICT" }));
        renderEditor(draft());
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: "Draf bentrok dengan data lain" }));
        expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
    });
});

describe("stale version (409)", () => {
    const conflict = async () => {
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang" }));
    };

    test("keeps the unsaved edits in view and applies them on request", async () => {
        detailMock.mockResolvedValue(draft({ version: 2, notes: "Dari pengguna lain" }));
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        renderEditor(draft());
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await conflict();
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Anda: Catatan saya");
        expect(review.textContent).toContain("Tersimpan: Dari pengguna lain");
        replaceDraftMock.mockResolvedValueOnce(draft({ version: 3 }));
        fireEvent.click(screen.getByRole("button", { name: "Pakai perubahan saya" }));
        await waitFor(() => expect(screen.queryByRole("region", { name: "Perubahan Anda yang belum tersimpan" })).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(2));
        const [, body] = replaceDraftMock.mock.calls[1] as [string, { expected_version: number; notes: string }];
        expect(body).toMatchObject({ expected_version: 2, notes: "Catatan saya" });
    });

    test("names a material that only the saved version has", async () => {
        const twoLines = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1250), { ...rmLineSeed("rm-b", 4, 900), name: "RM B Baru" }] });
        detailMock.mockResolvedValue({ ...draft({ version: 2 }), items: twoLines.items });
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        renderEditor(draft());
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await conflict();
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Item dihapus · RM-B - RM B Baru");
        expect(review.textContent).not.toContain("00000000-0000-4000-8000-0000000000b2");
    });

    test("a failed explicit reload keeps the edits and the conflict, says so locally, and recovers with the fresh version and a review", async () => {
        detailMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal memuat"));
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        renderEditor(draft());
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await conflict();
        expect(await screen.findByText(/Gagal memuat ulang data/)).toBeDefined();
        // The conflict stays: the save is still blocked, and nothing was reset.
        expect((screen.getByRole("button", { name: "Simpan Draf" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.queryByRole("region", { name: "Perubahan Anda yang belum tersimpan" })).toBeNull();
        expect((screen.getByLabelText("Catatan") as HTMLTextAreaElement).value).toBe("Catatan saya");
        // The retry reads again (not a cached answer) and recovers.
        detailMock.mockResolvedValue(draft({ version: 2, notes: "Dari pengguna lain" }));
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Anda: Catatan saya");
        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(/Gagal memuat ulang data/)).toBeNull();
    });
});
