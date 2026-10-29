// @vitest-environment jsdom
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
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} }) }));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }) }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: vi.fn().mockResolvedValue({ id: "r", base: "IDR", rates: {}, fetched_at: new Date(), stale: false }) }));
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
});

describe("line reason (AC28)", () => {
    test("a WO line shows 'Alasan qty beda WO' filled with the stored reason", () => {
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        const reason = screen.getByLabelText("Alasan qty beda WO") as HTMLTextAreaElement;
        expect(reason.value).toBe("Sisa stok gudang kurang");
    });

    test("the field hides when the quantity equals the open WO quantity and shows again when it differs", () => {
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        const [lineB, lineA] = screen.getAllByLabelText(/^Qty Pesan$/);
        expect(lineB).toBeDefined();
        fireEvent.change(lineA!, { target: { value: "100" } });
        expect(screen.queryByLabelText("Alasan qty beda WO")).toBeNull();
        fireEvent.change(lineA!, { target: { value: "90" } });
        expect(screen.getByLabelText("Alasan qty beda WO")).toBeDefined();
    });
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

describe("slug error mapping (AC35)", () => {
    // The detail lists item B first, A second. Only A misses its reason, so only A's field is marked.
    test("a gate key marks the row of that item slug, not the row at the same index", async () => {
        const missing = { ...withAllocation(), item_extras: { "poi-rm-a": { manual_reason: null, wo_open_qty: 100 }, "poi-rm-b": { manual_reason: null, wo_open_qty: null } }, completeness_missing: ["items[poi-rm-a].manual_reason"] };
        render(<PurchaseOrderEditor initial={missing} />, { wrapper });
        expect(await screen.findByText("Alasan qty beda WO wajib diisi")).toBeDefined();
        // One message, inside row 2 (item A), though A is not the first row of the form.
        const messages = screen.getAllByText("Alasan qty beda WO wajib diisi");
        expect(messages).toHaveLength(1);
        const lineA = screen.getByRole("article", { name: "Baris 2" });
        expect(lineA.contains(messages[0]!)).toBe(true);
        expect(screen.getByRole("article", { name: "Baris 1" }).textContent).not.toContain("wajib diisi");
    });

    test("a key without a field of its own (vat, charges, unknown) shows a form message (s1-F4)", async () => {
        render(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["vat", "charges", "brand_new_key"] }} />, { wrapper });
        expect(screen.queryByText("Alasan qty beda WO wajib diisi")).toBeNull();
        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
        expect(screen.getByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();
        expect(screen.getByText("Data PO belum lengkap")).toBeDefined();
    });

    test("destination_warehouse marks the warehouse field (s1-F4)", async () => {
        const noWarehouse = { ...withAllocation(), destination_warehouse: null, completeness_missing: ["destination_warehouse"] };
        render(<PurchaseOrderEditor initial={noWarehouse} />, { wrapper });
        expect(await screen.findByText("Gudang tujuan wajib dipilih")).toBeDefined();
    });

    // s1-F3, s3-F4: submit fails with 422 PO_INCOMPLETE, the editor opens with the server keys, the user fixes.
    test("a server missing key shows the reason field even when the local hint says the reason is not needed", async () => {
        // Qty equals the open WO quantity, so the local hint hides the reason field.
        const hinted = { ...withAllocation(), items: withAllocation().items!.map((item) => item.slug === "poi-rm-a" ? { ...item, ordered_qty: 100 } : item) };
        render(<PurchaseOrderEditor initial={{ ...hinted, completeness_missing: ["items[poi-rm-a].manual_reason"] }} />, { wrapper });
        expect(await screen.findByText("Alasan qty beda WO wajib diisi")).toBeDefined();
        expect(screen.getByLabelText("Alasan qty beda WO")).toBeDefined();
    });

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

    test("a PO_CHARGE_CHOICE_CONFLICT 422 shows a message on the form", async () => {
        replaceDraftMock.mockRejectedValue(new ApiClientError(422, "Pilihan biaya bentrok dengan biaya yang ada", { code: "PO_CHARGE_CHOICE_CONFLICT" }));
        render(<PurchaseOrderEditor initial={withAllocation()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: "Pilihan biaya bentrok dengan biaya yang ada" }));
    });
});
