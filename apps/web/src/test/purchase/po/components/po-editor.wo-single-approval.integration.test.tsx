// @vitest-environment jsdom
// Integration proof (AC36, AC35, BR11): this file mocks the SERVICE below the hooks on purpose, so the real
// useFormPurchaseOrder runs and the body that reaches replaceDraft, and the 422 that comes back, are the ones asserted.
// The display behaviour of the editor (line reason, gate messages) is in po-editor.wo-single-approval.test.tsx,
// which mocks the hooks (FQ03).
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const replaceDraftMock = vi.fn();
const detailMock = vi.fn();
const setAtomMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    createDraft: vi.fn(),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }),
    itemOptions: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25 } }),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }) }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: vi.fn().mockResolvedValue({ id: "r", base: "IDR", rates: {}, fetched_at: new Date(), stale: false }) }));
const chargeCategoryListMock = vi.fn();
vi.mock("@/features/master/charge-category/charge-category.service", () => ({ list: (...args: unknown[]) => chargeCategoryListMock(...args) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a>, useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true, hasAny: () => true }) }));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

// Two lines; the detail lists B first and A second (AC35). Line A has a Work Order allocation.
const base = buildPurchaseOrder({ items: [{ rmSlug: "rm-b", qty: 10, price: 5 }, { rmSlug: "rm-a", qty: 80, price: 5 }] });
const withAllocation = (): ResponsePurchaseOrderDTO => ({
    ...base,
    destination_warehouse: { slug: "wh-rm", name: "Gudang RM" },
    items: base.items!.map((item) => item.slug === "poi-rm-a"
        ? { ...item, allocations: [{ work_order_id: 1, month: 8, year: 2026, approved_qty: 100, allocated_qty: 80, cancelled_qty: 0, active_qty: 80 }], manual_qty: 0 }
        : item),
    item_extras: {
        "poi-rm-a": { manual_reason: "Sisa stok gudang kurang", wo_open_qty: 100 },
        "poi-rm-b": { manual_reason: null, wo_open_qty: null },
    },
    completeness_missing: null,
});

beforeEach(() => {
    replaceDraftMock.mockReset();
    detailMock.mockReset();
    setAtomMock.mockReset();
    chargeCategoryListMock.mockReset();
    chargeCategoryListMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 500, query: {} });
});

describe("saving keeps the reason (AC36)", () => {
    test("a notes-only edit sends the stored reason on the same item slug", async () => {
        replaceDraftMock.mockResolvedValue({ ...withAllocation() });
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "catatan baru" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalled());
        const [, body] = replaceDraftMock.mock.calls[0] as [string, { items: Array<{ item_slug: string; manual_reason: string | null }>; notes: string }];
        expect(body.notes).toBe("catatan baru");
        expect(body.items.find((item) => item.item_slug === "poi-rm-a")?.manual_reason).toBe("Sisa stok gudang kurang");
    });

    test("an untouched flag is not sent (the server keeps the stored value)", async () => {
        replaceDraftMock.mockResolvedValue({ ...withAllocation() });
        render(<PurchaseOrderEditor initial={{ ...withAllocation(), vat_exempt: true }} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalled());
        const [, body] = replaceDraftMock.mock.calls[0] as [string, Record<string, unknown>];
        expect(body).not.toHaveProperty("vat_exempt");
        expect(body).not.toHaveProperty("no_additional_charges");
    });

    test("turning a switch on sends that flag only", async () => {
        replaceDraftMock.mockResolvedValue({ ...withAllocation() });
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        fireEvent.click(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalled());
        const [, body] = replaceDraftMock.mock.calls[0] as [string, Record<string, unknown>];
        expect(body).toMatchObject({ no_additional_charges: true });
        expect(body).not.toHaveProperty("vat_exempt");
    });
});

describe("slug error mapping through the real hook (AC35, BR11)", () => {
    test("a real 422 PO_INCOMPLETE on save marks form B then A by slug", async () => {
        replaceDraftMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", {
            code: "PO_INCOMPLETE",
            details: { missing: ["items[poi-rm-a].manual_reason", "vat"] },
        }));
        render(<PurchaseOrderEditor initial={{ ...withAllocation(), item_extras: { "poi-rm-a": { manual_reason: null, wo_open_qty: 100 }, "poi-rm-b": { manual_reason: null, wo_open_qty: null } } }} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Alasan qty beda WO wajib diisi")).toBeDefined();
        const lineA = screen.getByRole("article", { name: "Baris 2" });
        expect(lineA.contains(screen.getByText("Alasan qty beda WO wajib diisi"))).toBe(true);
        expect(screen.getByRole("article", { name: "Baris 1" }).textContent).not.toContain("wajib diisi");
        expect(screen.getByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
    });

    // po-discount AC15, BR12: the editor total is a preview that subtracts a discount row; the server decides the saved total.
    const discountRow = { label: "Diskon", charge_type: "FIXED" as const, percent_value: null, amount: 50, category: { slug: "diskon", name: "Diskon" }, treatment: "DISCOUNT" as const };
    const withDiscount = (): ResponsePurchaseOrderDTO => ({ ...withAllocation(), charges: buildPurchaseOrder({ charges: [discountRow] }).charges });

    test("the editor total subtracts a discount row, and the body sends no treatment (AB2)", async () => {
        replaceDraftMock.mockResolvedValue({ ...withDiscount() });
        render(<PurchaseOrderEditor initial={withDiscount()} />, { wrapper });
        expect(screen.getByText(/Total PO:/).textContent).toMatch(/^Total PO:\s*Rp\s*400$/);
        // L136: the line subtotal on the same screen uses the same IDR format (whole rupiah).
        for (const subtotal of screen.getAllByText(/^Subtotal:/)) expect(subtotal.textContent).toMatch(/^Subtotal:\s*Rp\s*\d{1,3}(\.\d{3})*$/);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalled());
        const [, body] = replaceDraftMock.mock.calls[0] as [string, { charges: Array<Record<string, unknown>> }];
        expect(body.charges).toEqual([{ label: "Diskon", charge_type: "FIXED", category_slug: "diskon", fixed_amount: 50 }]);
    });

    // po-discount BR11, C-F1: the term amounts use the supplier payable (goods - discount + supplier charges), not the grand total.
    test("the payment term preview uses the supplier payable, while Total PO keeps the grand total", async () => {
        // The form row keeps no billed_by; the master list tells the preview that "bea-masuk" is a third-party charge.
        chargeCategoryListMock.mockResolvedValue({ items: [
            { slug: "diskon", name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER" },
            { slug: "bea-masuk", name: "Bea masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" },
        ], total: 2, page: 1, take: 500, query: {} });
        const po = buildPurchaseOrder({
            items: [{ rmSlug: "rm-a", qty: 100, price: 10_000 }],
            payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }],
            charges: [
                { label: "Diskon", charge_type: "FIXED", percent_value: null, amount: 100_000, category: { slug: "diskon", name: "Diskon" }, treatment: "DISCOUNT" },
                { label: "Bea masuk", charge_type: "FIXED", percent_value: null, amount: 50_000, category: { slug: "bea-masuk", name: "Bea masuk" }, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" },
            ],
        });
        render(<PurchaseOrderEditor initial={{ ...po, destination_warehouse: { slug: "wh-rm", name: "Gudang RM" } }} />, { wrapper });
        const termRow = screen.getByLabelText("Persentase termin 1").closest(".grid");
        await waitFor(() => expect(termRow?.textContent).toMatch(/Rp\s*900\.000/));
        expect(termRow?.textContent).not.toMatch(/950\.000/);
        expect(screen.getByText(/Total PO:/).textContent).toMatch(/^Total PO:\s*Rp\s*950\.000$/);
    });

    test("a PO_DISCOUNT_EXCEEDS_SUBTOTAL 422 shows the message on the charge section", async () => {
        replaceDraftMock.mockRejectedValue(new ApiClientError(422, "Discount is more than the subtotal", { code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" }));
        render(<PurchaseOrderEditor initial={withDiscount()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        expect(await screen.findByText("Diskon melebihi nilai barang")).toBeDefined();
        expect(setAtomMock).not.toHaveBeenCalled();
    });

    test("a PO_CHARGE_CHOICE_CONFLICT 422 shows a message on the form", async () => {
        replaceDraftMock.mockRejectedValue(new ApiClientError(422, "Pilihan biaya bentrok dengan biaya yang ada", { code: "PO_CHARGE_CHOICE_CONFLICT" }));
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: "Pilihan biaya bentrok dengan biaya yang ada" }));
    });
});
