// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const setAtomMock = vi.fn();

// FQ03 (CODE branch w8 F1): the component test mocks the feature hook modules, not the services below them. The body
// that reaches the service and the real 422 mapping are in po-editor.wo-single-approval.integration.test.tsx.
vi.mock("@/features/purchase/po/use.po", () => ({
    useFormPurchaseOrder: () => ({ create: { mutateAsync: vi.fn(), isPending: false }, replace: { mutateAsync: vi.fn(), isPending: false } }),
    usePurchaseOrderItemOptions: () => ({ data: [], isLoading: false, isFetching: false, isError: false, refetch: () => undefined, hasNextPage: false, isFetchingNextPage: false, loadMore: () => undefined }),
}));
vi.mock("@/features/purchase/po/use.po-supplier-options", async () => ({
    usePurchaseOrderSupplierOptions: (await import("../fixtures")).emptyEditorDataHooks.supplierOptions,
}));
vi.mock("@/features/warehouse/use.warehouse", async () => ({
    useWarehouseQuery: (await import("../fixtures")).emptyEditorDataHooks.warehouseQuery,
}));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", async () => ({
    useExchangeRates: (await import("../fixtures")).emptyEditorDataHooks.exchangeRates,
}));
vi.mock("@/features/inventory/rm/use.rm", async () => ({
    useInventoryRMQuery: (await import("../fixtures")).emptyEditorDataHooks.inventoryRmQuery,
}));
vi.mock("@/features/master/charge-category/use.charge-category-picker", async () => {
    const { chargeCategorySelectorFake } = await import("../fixtures");
    return { useChargeCategorySelector: chargeCategorySelectorFake([]) };
});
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

    // CODE branch w6b F1 (FF06, FU04): the notes follow the server list. A reload that brings a complete PO clears them.
    test("a missing → complete transition removes the form messages", async () => {
        const { rerender } = render(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["vat", "charges"] }} />, { wrapper });
        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
        expect(screen.getByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();

        rerender(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: [] }} />);

        await waitFor(() => expect(screen.queryByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeNull());
        expect(screen.queryByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeNull();
    });

    // CODE branch whole-branch round 2, w6b F1: the user fixes the choice with the prop unchanged. The switch that answers a
    // key clears that key's message and no other. "vat" is answered by "Non-PPN" and "charges" by "Tanpa biaya tambahan".
    test("turning on the matching switch removes only the message of that key", async () => {
        render(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["vat", "charges"] }} />, { wrapper });
        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
        expect(screen.getByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();

        fireEvent.click(screen.getByRole("switch", { name: "Non-PPN" }));

        await waitFor(() => expect(screen.queryByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeNull());
        expect(screen.getByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();

        fireEvent.click(screen.getByRole("switch", { name: "Tanpa biaya tambahan" }));

        await waitFor(() => expect(screen.queryByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeNull());
    });

    test("turning the switch off again brings the message back: the PO is incomplete again", async () => {
        render(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["vat"] }} />, { wrapper });
        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
        fireEvent.click(screen.getByRole("switch", { name: "Non-PPN" }));
        await waitFor(() => expect(screen.queryByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeNull());

        fireEvent.click(screen.getByRole("switch", { name: "Non-PPN" }));

        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();
    });

    test("a missing → still missing transition keeps only the remaining message", async () => {
        const { rerender } = render(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["vat", "charges"] }} />, { wrapper });
        expect(await screen.findByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeDefined();

        rerender(<PurchaseOrderEditor initial={{ ...withAllocation(), completeness_missing: ["charges"] }} />);

        await waitFor(() => expect(screen.queryByText("Pilih biaya PPN atau aktifkan Non-PPN")).toBeNull());
        expect(screen.getByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();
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


});
