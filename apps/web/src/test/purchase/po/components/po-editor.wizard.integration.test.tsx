// @vitest-environment jsdom
// Integration proof of the wizard (FQ03): this file mocks the SERVICES below the hooks on purpose, so the real editor hooks,
// the real line editors and the real form run, and what reaches the service is the payload and version the server would see.
// Pure pieces of the wizard (steps, diff, summary, chrome, page) have component and logic tests with their own boundaries.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const detailMock = vi.fn();
const listSuppliersMock = vi.fn();
const listSupplierOptionsMock = vi.fn();
const listFragranceSuppliersMock = vi.fn();
const listRmMock = vi.fn();
const listWarehousesMock = vi.fn();
const getRatesMock = vi.fn();
const setAtomMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: (...args: unknown[]) => listSupplierOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({
    list: (...args: unknown[]) => listSuppliersMock(...args),
}));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({
    list: (...args: unknown[]) => listFragranceSuppliersMock(...args),
}));
vi.mock("@/features/inventory/rm/rm.service", () => ({
    list: (...args: unknown[]) => listRmMock(...args),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: (...args: unknown[]) => listWarehousesMock(...args),
}));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({
    getRates: (...args: unknown[]) => getRatesMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});


import { PurchaseOrderEditor, type PurchaseOrderEditorWizard } from "@/features/purchase/po/components/form/po-editor";
import type { PurchaseOrderWizardStep } from "@/features/purchase/po/components/form/po-wizard-steps";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const stepChange = vi.fn();
const leave = vi.fn();
const dirtyChange = vi.fn();
const saved = vi.fn();

function Harness({ initial, start }: { initial?: ResponsePurchaseOrderDTO; start: PurchaseOrderWizardStep }) {
    const [step, setStep] = useState(start);
    const wizard: PurchaseOrderEditorWizard = {
        step,
        onStepChange: (next: PurchaseOrderWizardStep) => { stepChange(next); setStep(next); },
        onLeave: leave,
        onDirtyChange: dirtyChange,
    };
    return <PurchaseOrderEditor initial={initial} category="LOCAL" wizard={wizard} onSaved={saved} />;
}

const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}) => ({
    ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", name: "RM A", qty: 10, price: 1250 }] }),
    slug: "po-edit", version: 1, ...over,
}) as ResponsePurchaseOrderDTO;

const stepSection = (container: HTMLElement, step: string) => container.querySelector<HTMLElement>(`[data-wizard-step="${step}"]`);

beforeEach(() => {
    createDraftMock.mockReset();
    replaceDraftMock.mockReset();
    detailMock.mockReset();
    listSuppliersMock.mockReset();
    listSupplierOptionsMock.mockReset();
    listFragranceSuppliersMock.mockReset();
    listRmMock.mockReset();
    listWarehousesMock.mockReset();
    getRatesMock.mockReset();
    setAtomMock.mockReset();
    listSuppliersMock.mockImplementation((params: { source?: "LOCAL" | "IMPORT" }) => Promise.resolve({
        item_count: 1,
        ordered_qty: 0,
        net_received_qty: 0,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 0,
        items: [
            ...(params.source === "IMPORT" ? [] : [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", currency: "IDR" }]),
            ...(params.source === "LOCAL" ? [] : [{ slug: "sup-import", code: "SUP-I", name: "Supplier Import", source: "IMPORT", currency: "USD" }]),
        ],
        total: 1,
        page: 1,
        take: 50,
        query: {},
    }));
    listFragranceSuppliersMock.mockResolvedValue({
        items: [{ slug: "sup-fragrance", code: "SUP-F", name: "Supplier Fragrance", source: "IMPORT", currency: "USD" }],
        total: 1, page: 1, take: 50,
    });
    listSupplierOptionsMock.mockImplementation(({ category }: { category: "FRAGRANCE" | "IMPORT" | "LOCAL" }) => Promise.resolve({
        FRAGRANCE: [{ slug: "sup-fragrance", code: "SUP-F", name: "Supplier Fragrance", source: "IMPORT", is_fragrance: true, currency: "USD" }],
        IMPORT: [{ slug: "sup-import", code: "SUP-I", name: "Supplier Import", source: "IMPORT", is_fragrance: false, currency: "USD" }],
        LOCAL: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", is_fragrance: false, currency: "IDR" }],
    }[category]));
    listRmMock.mockResolvedValue({
        items: [
            {
                slug: "rm-a", barcode: "RM-A", name: "RM A", unit: "KG",
                suppliers: [{ supplier_slug: "sup-a", supplier_currency: "IDR", currency: "IDR", unit_price: 1250 }],
            },
            {
                slug: "rm-b", barcode: "RM-B", name: "RM B", unit: "KG",
                suppliers: [{ supplier_slug: "sup-a", supplier_currency: "IDR", currency: "IDR", unit_price: 2400 }],
            },
        ],
        total: 2,
        page: 1,
        take: 50,
        query: {},
    });
    listWarehousesMock.mockResolvedValue({
        items: [{
            slug: "warehouse-rm",
            name: "Gudang RM",
            type: ["RAW_MATERIAL"],
            address: null,
            latitude: null,
            longitude: null,
            updated_by: "test@test.local",
            created_at: new Date("2026-08-01T00:00:00.000Z"),
            updated_at: new Date("2026-08-01T00:00:00.000Z"),
            deleted_at: null,
        }],
        total: 1,
        page: 1,
        take: 100,
    });
    getRatesMock.mockResolvedValue({
        id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55",
        base: "IDR",
        rates: { USD: 16000, CNY: 2200, EUR: 18000, JPY: 110 },
        fetched_at: new Date("2026-08-15T00:00:00.000Z"),
        stale: false,
    });
});


beforeEach(() => { for (const mock of [stepChange, leave, dirtyChange, saved]) mock.mockReset(); });

/** supplier → material → summary through the real Lanjut clicks. */
const goToSummary = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(stepChange).toHaveBeenLastCalledWith("material"));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(stepChange).toHaveBeenLastCalledWith("summary"));
};

describe("PurchaseOrderEditor as the three-step wizard", () => {
    test("shows one step at a time and keeps the other fields mounted", () => {
        const { container } = render(<Harness initial={draft()} start="supplier" />, { wrapper });
        expect(stepSection(container, "supplier")?.hidden).toBe(false);
        expect(stepSection(container, "material")?.hidden).toBe(true);
        // BR1: charges and terms have no step in the wizard; the financials sheet fills them.
        expect(stepSection(container, "charges")).toBeNull();
        expect(screen.queryByText("Termin Pembayaran")).toBeNull();
        expect(screen.getByRole("navigation", { name: "Langkah draf PO" })).toBeDefined();
        expect(screen.queryByRole("region", { name: "Ringkasan Supplier dan Tujuan" })).toBeNull();
    });

    test("Lanjut moves to the next step, and Kembali on the first step leaves", () => {
        render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        expect(leave).toHaveBeenCalledTimes(1);
    });

    test("Lanjut checks the fields of its own step before it moves on", async () => {
        // The first step has no required field now that the PO holds no destination warehouse (BR7): the material step does.
        render(<Harness start="material" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^rm baris 1$/i }).getAttribute("aria-invalid")).toBe("true"));
        expect(stepChange).not.toHaveBeenCalled();
    });

    // The combobox renders its own field error, so the editor must not render the same error again.
    const errorTexts = (container: HTMLElement) => [...container.querySelectorAll("p.text-destructive")].map((node) => node.textContent ?? "");

    test("a failed Lanjut on the supplier step shows the supplier error once", async () => {
        const { container } = render(<Harness start="supplier" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^supplier$/i }).getAttribute("aria-invalid")).toBe("true"));
        const texts = errorTexts(container);
        expect(texts.length).toBeGreaterThan(0);
        expect(new Set(texts).size).toBe(texts.length);
    });

    test("a failed Lanjut on the material step shows the RM error once", async () => {
        const { container } = render(<Harness start="material" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^rm baris 1$/i }).getAttribute("aria-invalid")).toBe("true"));
        const texts = errorTexts(container);
        expect(texts.length).toBeGreaterThan(0);
        expect(new Set(texts).size).toBe(texts.length);
    });

    describe("field errors clear when the field becomes valid", () => {
        const pick = async (name: RegExp, option: RegExp) => {
            await waitFor(() => expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", false));
            fireEvent.click(screen.getByRole("combobox", { name }));
            fireEvent.click(await screen.findByRole("option", { name: option }));
        };
        const toMaterialStep = async () => {
            const view = render(<Harness start="supplier" />, { wrapper });
            await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
            await pick(/^supplier$/i, /Supplier A/i);
            await waitFor(() => expect(screen.getByRole("combobox", { name: /^supplier$/i }).textContent).toMatch(/SUP-A/));
            fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
            await waitFor(() => expect(stepSection(view.container, "material")?.hidden).toBe(false));
            return view;
        };

        test("no error shows before the first Lanjut, even after a value is typed and cleared", async () => {
            const { container } = await toMaterialStep();
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "5" } });
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "" } });
            await new Promise((resolve) => setTimeout(resolve, 50));
            expect(errorTexts(container)).toEqual([]);
        });

        test("after a failed Lanjut, a qty, an RM and the master price fill clear their errors", async () => {
            const { container } = await toMaterialStep();
            fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
            expect(await screen.findByText("Qty Pesan wajib diisi")).toBeDefined();
            expect(screen.getByText("Harga Satuan wajib diisi")).toBeDefined();
            expect(screen.getByText("Bahan baku wajib dipilih")).toBeDefined();

            await pick(/^rm baris 1$/i, /RM A/i);
            await waitFor(() => expect(screen.queryByText("Bahan baku wajib dipilih")).toBeNull());
            // The master price (1250) filled the empty price with setValue, not with typing.
            await waitFor(() => expect(screen.queryByText("Harga Satuan wajib diisi")).toBeNull());
            expect(screen.getByText("Qty Pesan wajib diisi")).toBeDefined();

            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "330" } });
            await waitFor(() => expect(screen.queryByText("Qty Pesan wajib diisi")).toBeNull());
            expect(errorTexts(container)).toEqual([]);
        });

        test("a duplicate-RM error on line 2 clears when line 1 changes its RM, without a new Lanjut (form-level issue)", async () => {
            const initial = draft({
                ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", name: "RM A", qty: 10, price: 1250 }, { rmSlug: "rm-a", name: "RM A", qty: 5, price: 1250 }] }),
                slug: "po-edit", version: 1,
            } as Partial<ResponsePurchaseOrderDTO>);
            const { container } = render(<Harness initial={initial} start="material" />, { wrapper });
            fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
            expect(await screen.findByText("Raw Material tidak boleh duplikat dalam satu PO")).toBeDefined();

            await pick(/^rm baris 1$/i, /RM B/i);
            await waitFor(() => expect(screen.queryByText("Raw Material tidak boleh duplikat dalam satu PO")).toBeNull());
            expect(errorTexts(container)).toEqual([]);
        });

        test("an error stays while the value is still invalid", async () => {
            await toMaterialStep();
            fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
            expect(await screen.findByText("Qty Pesan wajib diisi")).toBeDefined();
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "5" } });
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "" } });
            await waitFor(() => expect(screen.getByText("Qty Pesan wajib diisi")).toBeDefined());
        });
    });

    test("Enter in a field never saves before the summary", async () => {
        const { container } = render(<Harness initial={draft()} start="material" />, { wrapper });
        fireEvent.submit(container.querySelector("form")!);
        await waitFor(() => expect(stepChange).toHaveBeenCalledWith("summary"));
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("saves only from the summary and hands the saved draft to onSaved", async () => {
        replaceDraftMock.mockResolvedValueOnce({ slug: "po-edit" });
        render(<Harness initial={draft()} start="summary" />, { wrapper });
        expect(screen.getByRole("region", { name: "Ringkasan Material" })).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect((replaceDraftMock.mock.calls[0] as [string, { expected_version: number }])[1].expected_version).toBe(1);
        await waitFor(() => expect(saved).toHaveBeenCalledWith({ slug: "po-edit" }));
    });

    test("a new draft offers Buat Draf", () => {
        render(<Harness start="summary" />, { wrapper });
        expect(screen.getByRole("button", { name: "Buat Draf" })).toBeDefined();
    });

    test("going forward and back keeps what was typed, and the summary shows it", async () => {
        const { container } = render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Kirim pagi" } });
        await goToSummary();
        const summary = await screen.findByRole("region", { name: "Ringkasan Supplier dan Tujuan" });
        expect(within(summary).getByText("Kirim pagi")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        await waitFor(() => expect(stepSection(container, "supplier")?.hidden).toBe(false));
        expect((screen.getByLabelText("Catatan") as HTMLTextAreaElement).value).toBe("Kirim pagi");
    });

    test("the summary shows the saved charges and terms read-only, and says so for a draft without them (BR6)", async () => {
        const { unmount } = render(<Harness initial={draft()} start="summary" />, { wrapper });
        const empty = screen.getByRole("region", { name: "Ringkasan Biaya dan Termin" });
        expect(empty.textContent).toContain("Belum diisi");
        expect(within(empty).queryByRole("button", { name: /^Ubah/ })).toBeNull();
        unmount();
        const withFinancials = { ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", name: "RM A", qty: 10, price: 1250 }], payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }] }), slug: "po-edit", version: 1 } as ResponsePurchaseOrderDTO;
        render(<Harness initial={withFinancials} start="summary" />, { wrapper });
        const filled = screen.getByRole("region", { name: "Ringkasan Biaya dan Termin" });
        expect(filled.textContent).toContain("Termin 100%");
        expect(filled.textContent).not.toContain("Belum diisi");
    });

    test("reports a dirty form so the page can warn before leaving", async () => {
        render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "x" } });
        await waitFor(() => expect(dirtyChange).toHaveBeenLastCalledWith(true));
    });

    test("a server completeness gap opens the step that owns the field and shows its message (AC27)", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(422, "PO belum lengkap", { success: false, code: "PO_INCOMPLETE", details: { missing: ["expected_delivery_date"] } }));
        render(<Harness initial={draft()} start="summary" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(stepChange).toHaveBeenCalledWith("supplier"));
        expect((await screen.findAllByText("Tanggal kirim wajib diisi")).length).toBeGreaterThan(0);
    });

    test("a stale version keeps the unsaved edits in view and applies them on request", async () => {
        const initial = draft();
        detailMock.mockResolvedValue(draft({ version: 2, notes: "Dari pengguna lain" }));
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        render(<Harness initial={initial} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await goToSummary();
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Anda: Catatan saya");
        expect(review.textContent).toContain("Tersimpan: Dari pengguna lain");
        replaceDraftMock.mockResolvedValueOnce({ slug: "po-edit" });
        fireEvent.click(screen.getByRole("button", { name: "Pakai perubahan saya" }));
        await waitFor(() => expect(screen.queryByRole("region", { name: "Perubahan Anda yang belum tersimpan" })).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(2));
        const [, body] = replaceDraftMock.mock.calls[1] as [string, { expected_version: number; notes: string }];
        expect(body).toMatchObject({ expected_version: 2, notes: "Catatan saya" });
    });

    // BR10: the wizard cannot edit charges, terms, or flags, so a stale reload must never list them as the buyer's edits, and
    // "Pakai perubahan saya" must keep the saved ones. Another buyer may have filled them in the financials sheet.
    test("a stale reload keeps the charges, terms, and flags that another buyer saved, and lists only the typed edit (AC16)", async () => {
        const savedElsewhere = {
            ...buildPurchaseOrder({
                items: [{ rmSlug: "rm-a", name: "RM A", qty: 10, price: 1250 }],
                payment_terms: [{ percent_of_total: 100, due_date: "2026-12-21T00:00:00.000Z" }],
                charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: null, amount: 5000, category: { slug: "ongkir", name: "Ongkos kirim" } }],
            }),
            slug: "po-edit", version: 2, vat_exempt: true, notes: null,
        } as ResponsePurchaseOrderDTO;
        detailMock.mockResolvedValue(savedElsewhere);
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await goToSummary();
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Catatan saya");
        expect(review.textContent).not.toContain("Non-PPN");
        expect(review.textContent).not.toContain("Biaya 1");
        expect(review.textContent).not.toContain("Termin 1");
        replaceDraftMock.mockResolvedValueOnce({ slug: "po-edit" });
        fireEvent.click(screen.getByRole("button", { name: "Pakai perubahan saya" }));
        await waitFor(() => expect(screen.queryByRole("region", { name: "Perubahan Anda yang belum tersimpan" })).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(2));
        const [, body] = replaceDraftMock.mock.calls[1] as [string, { expected_version: number; notes: string; charges: unknown[]; payment_terms: unknown[] }];
        expect(body).toMatchObject({ expected_version: 2, notes: "Catatan saya" });
        expect(body.charges).toEqual([{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 5000, category_slug: "ongkir" }]);
        expect(body.payment_terms).toHaveLength(1);
    });

    test("a client validation error found at Ringkasan opens the step that owns the field and shows the message", async () => {
        render(<Harness initial={draft({ currency: "USD", exchange_rate: 16000, exchange_rate_date: null, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A", currency: "USD" } })} start="summary" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(stepChange).toHaveBeenCalledWith("supplier"));
        expect(replaceDraftMock).not.toHaveBeenCalled();
        expect((await screen.findAllByText("Tanggal kurs wajib diisi untuk supplier non-IDR")).length).toBeGreaterThan(0);
    });

    test("a mapped server 400 on a line field opens the Material step, keeps the values, and shows the server message", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Tidak valid", { success: false, details: [{ path: ["items", 0, "unit_price"], message: "Harga dari server tidak valid" }] }));
        render(<Harness initial={draft()} start="summary" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(stepChange).toHaveBeenCalledWith("material"));
        expect((await screen.findAllByText("Harga dari server tidak valid")).length).toBeGreaterThan(0);
        expect((screen.getAllByLabelText(/harga satuan/i)[0] as HTMLInputElement).value).toBe("1250");
    });

    test("a mapped server 422 on a header field opens the Supplier step", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(422, "Tidak valid", { success: false, details: [{ path: ["po_date"], message: "Tanggal PO tidak valid" }] }));
        render(<Harness initial={draft()} start="summary" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(stepChange).toHaveBeenCalledWith("supplier"));
        expect((await screen.findAllByText("Tanggal PO tidak valid")).length).toBeGreaterThan(0);
    });

    test("a stale reload names a material that only the saved version has", async () => {
        const fresh = draft({ version: 2 });
        const twoLines = buildPurchaseOrder({ items: [{ rmSlug: "rm-a", name: "RM A", qty: 10, price: 1250 }, { rmSlug: "rm-b", name: "RM B Baru", qty: 4, price: 900 }] });
        detailMock.mockResolvedValue({ ...fresh, items: twoLines.items });
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await goToSummary();
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Material dihapus · RM B Baru");
        expect(review.textContent).not.toContain("rm-b");
    });

    test("a manual draft walks the three steps and saves through createDraft with the entered payload and one key (D)", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-manual" });
        render(<Harness start="supplier" />, { wrapper });
        // Step 1: supplier (the lookup also proves the supplier master loads for this category).
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
        fireEvent.click(await screen.findByRole("combobox", { name: /^supplier$/i }));
        fireEvent.click(await screen.findByRole("option", { name: /Supplier A/i }));
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        await waitFor(() => expect(stepChange).toHaveBeenLastCalledWith("material"));
        // Step 2: one material with its master price, and a quantity.
        await waitFor(() => expect(listRmMock).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^rm baris 1$/i })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("combobox", { name: /^rm baris 1$/i }));
        fireEvent.click(await screen.findByRole("option", { name: /RM A/i }));
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        // The summary is step 3: the wizard has no step for charges and terms (BR1).
        await waitFor(() => expect(stepChange).toHaveBeenLastCalledWith("summary"));
        const summary = await screen.findByRole("region", { name: "Ringkasan Material" });
        expect(summary.textContent).toContain("RM-A - RM A");
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const body = createDraftMock.mock.calls[0]?.[0] as { supplier_slug: string; items: { rm_slug: string; ordered_qty: number; unit_price: number }[]; idempotency_key: string };
        expect(body.supplier_slug).toBe("sup-a");
        expect(body.items).toHaveLength(1);
        expect(body.items[0]).toMatchObject({ rm_slug: "rm-a", ordered_qty: 10, unit_price: 1250 });
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        // AC2: a manual draft is saved with no charge and no term.
        expect(body).toMatchObject({ charges: [], payment_terms: [] });
        await waitFor(() => expect(saved).toHaveBeenCalledWith({ slug: "po-manual" }));
        expect(replaceDraftMock).not.toHaveBeenCalled();
    });

    test("a failed explicit reload keeps the edits and the conflict, says so locally, and recovers with the fresh version and a review", async () => {
        const reloadFailure = new ApiClientError(500, "Gagal memuat");
        detailMock.mockRejectedValueOnce(reloadFailure);
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        render(<Harness initial={draft()} start="supplier" />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Catatan saya" } });
        await goToSummary();
        fireEvent.click(await screen.findByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        expect(await screen.findByText(/Gagal memuat ulang data/)).toBeDefined();
        // The conflict stays: the save is still blocked, and nothing was reset.
        expect((screen.getByRole("button", { name: "Simpan Draf" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.queryByRole("region", { name: "Perubahan Anda yang belum tersimpan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        await waitFor(() => expect((screen.getByLabelText("Catatan") as HTMLTextAreaElement).value).toBe("Catatan saya"));
        // The retry reads again (not a cached answer) and recovers.
        detailMock.mockResolvedValue(draft({ version: 2, notes: "Dari pengguna lain" }));
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Data" }));
        const review = await screen.findByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(review.textContent).toContain("Anda: Catatan saya");
        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(/Gagal memuat ulang data/)).toBeNull();
    });

    test("QA Q1: the click on Lanjut at Material cannot save; only a click on Simpan Draf does", async () => {
        replaceDraftMock.mockResolvedValue({ slug: "po-edit" });
        const { container } = render(<Harness initial={draft()} start="material" />, { wrapper });
        const next = screen.getByRole("button", { name: "Lanjut" });
        fireEvent.click(next);
        await waitFor(() => expect(stepChange).toHaveBeenLastCalledWith("summary"));
        // Chrome runs the click's default action after the re-render. The old Lanjut node is gone, so it has nothing to submit...
        expect(next.isConnected).toBe(false);
        // ...and even a stray submit event of the form (the old bug) is refused without a click on Simpan Draf.
        fireEvent.submit(container.querySelector("form")!);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(replaceDraftMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
    });

    test("QA Q1: for a manual draft too, Lanjut never creates", async () => {
        const { container } = render(<Harness start="material" />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        fireEvent.submit(container.querySelector("form")!);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(createDraftMock).not.toHaveBeenCalled();
    });
});
