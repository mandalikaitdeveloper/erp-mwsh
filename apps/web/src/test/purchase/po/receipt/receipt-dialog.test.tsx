/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
// jsdom has no scrollIntoView; Radix Select calls it when scrolling the
// highlighted item into view on open (see forecast/components/index.test.tsx
// for the same established workaround).
Element.prototype.scrollIntoView = vi.fn();

const createReceiptMock = vi.fn();
const warehouseListMock = vi.fn();
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/receipt/receipt.service", () => ({
    create: (...args: unknown[]) => createReceiptMock(...args),
    reverse: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: (...args: unknown[]) => warehouseListMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));

import { ReceiptDialog } from "@/features/purchase/po/receipt/components/receipt-dialog";

const po: ResponsePurchaseOrderDTO = {
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "PARTIALLY_RECEIVED",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 4,
    po_date: new Date("2026-08-01T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    payment_status: "UNPAID",
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-01T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-01T00:00:00.000Z"),
    updated_at: new Date("2026-08-01T00:00:00.000Z"),
    item_count: 1,
    ordered_qty: 0,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 0,
    items: [
        {
            slug: "item-open",
            rm: { slug: "rm-a", code: "RM-A", name: "RM Open", uom: "KG" },
            ordered_qty: 10,
            net_received_qty: 5,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 5,
            manual_qty: 10,
            unit_price: 100,
            line_total: 1000,
            line_total_idr: 1000,
            expected_delivery_date: null,
            estimated_arrival_date: null,
            notes: null,
            override_reason: null,
            allocations: [],
        },
        {
            slug: "item-closed",
            rm: { slug: "rm-b", code: "RM-B", name: "RM Closed", uom: "KG" },
            ordered_qty: 4,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 4,
            open_qty: 0,
            manual_qty: 4,
            unit_price: 100,
            line_total: 400,
            line_total_idr: 400,
            expected_delivery_date: null,
            estimated_arrival_date: null,
            notes: null,
            override_reason: null,
            allocations: [],
        },
    ],
    receipts: [],
    timeline: [],
};

function renderDialog(onOpenChange = vi.fn()) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return {
        onOpenChange,
        ...render(<ReceiptDialog open onOpenChange={onOpenChange} po={po} />, { wrapper }),
    };
}

async function selectWarehouse() {
    fireEvent.click(screen.getByRole("combobox", { name: "Gudang RM" }));
    fireEvent.click(await screen.findByRole("option", { name: "Gudang RM" }));
}

async function fillBasicReceipt(qty = "5") {
    await selectWarehouse();
    expect(screen.getByRole("button", { name: "Tanggal penerimaan" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("Qty RM Open"), { target: { value: qty } });
}

describe("ReceiptDialog", () => {
    beforeEach(() => {
        createReceiptMock.mockReset();
        warehouseListMock.mockReset();
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:receive");
        heldPermissions.add("warehouse:read");
        warehouseListMock.mockResolvedValue({
            items: [{
                slug: "wh-rm",
                name: "Gudang RM",
                type: ["RAW_MATERIAL"],
                address: null,
                latitude: null,
                longitude: null,
                updated_by: null,
                created_at: new Date("2026-01-01"),
                updated_at: new Date("2026-01-01"),
                deleted_at: null,
            }],
            total: 1,
            page: 1,
            take: 100,
        });
    });

    test("shows only open lines and loads RAW_MATERIAL warehouse options", async () => {
        renderDialog();
        expect(await screen.findByText("RM Open")).toBeDefined();
        expect(screen.queryByText("RM Closed")).toBeNull();
        fireEvent.click(screen.getByRole("combobox", { name: "Gudang RM" }));
        expect(await screen.findByRole("option", { name: "Gudang RM" })).toBeDefined();
        expect(warehouseListMock).toHaveBeenCalledWith(expect.objectContaining({
            type: "RAW_MATERIAL",
            take: 100,
        }));
    });

    test("defaults the receipt date using the Jakarta calendar date", () => {
        vi.useFakeTimers();
        try {
            vi.setSystemTime(new Date("2026-08-11T18:00:00.000Z"));
            renderDialog();

            expect(screen.getByRole("button", { name: "Tanggal penerimaan" }).textContent).toContain("August 12th, 2026");
        } finally {
            vi.useRealTimers();
        }
    });

    test("requires over-receipt reason when qty exceeds current open qty", async () => {
        renderDialog();
        await fillBasicReceipt("6");
        fireEvent.click(screen.getByRole("button", { name: "Simpan penerimaan" }));
        expect(await screen.findByText(/alasan over-receipt wajib diisi/i)).toBeDefined();
        expect(createReceiptMock).not.toHaveBeenCalled();
    });

    test("asks the user to select a RAW_MATERIAL warehouse before submitting", async () => {
        renderDialog();
        fireEvent.change(screen.getByLabelText("Qty RM Open"), { target: { value: "5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan penerimaan" }));

        expect((await screen.findByRole("alert")).textContent).toBe("Pilih gudang RAW_MATERIAL terlebih dahulu");
        expect(createReceiptMock).not.toHaveBeenCalled();
    });

    test("submits received and missing qty separately", async () => {
        createReceiptMock.mockResolvedValueOnce({ slug: "rcv-a", po_version: 5 });
        renderDialog();
        await selectWarehouse();

        fireEvent.change(screen.getByLabelText("Qty RM Open"), {
            target: { value: "3" },
        });
        fireEvent.change(screen.getByLabelText("Missing QTY RM Open"), {
            target: { value: "2" },
        });

        expect((screen.getByLabelText("Qty RM Open") as HTMLInputElement).value).toBe("3");
        expect((screen.getByLabelText("Missing QTY RM Open") as HTMLInputElement).value).toBe("2");
        fireEvent.click(screen.getByRole("button", { name: "Simpan penerimaan" }));
        await waitFor(() => expect(createReceiptMock).toHaveBeenCalledTimes(1));
        expect(createReceiptMock.mock.calls[0]![1]).toMatchObject({
            items: [{ po_item_slug: "item-open", qty: 3, missing_qty: 2 }],
        });
    });

    test("reuses one idempotency key for same-open-cycle retry and preserves values on 409", async () => {
        createReceiptMock
            .mockRejectedValueOnce(Object.assign(new Error("Versi berubah"), { status: 409 }))
            .mockResolvedValueOnce({ slug: "rcv-a", po_version: 5 });
        const { onOpenChange } = renderDialog();
        await fillBasicReceipt();

        fireEvent.click(screen.getByRole("button", { name: "Simpan penerimaan" }));
        await waitFor(() => expect(createReceiptMock).toHaveBeenCalledTimes(1));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect((screen.getByLabelText("Qty RM Open") as HTMLInputElement).value).toBe("5");
        expect(await screen.findByText(/sudah berubah oleh pengguna lain/i)).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Simpan penerimaan" }));
        await waitFor(() => expect(createReceiptMock).toHaveBeenCalledTimes(2));
        const firstBody = createReceiptMock.mock.calls[0]![1] as { idempotency_key: string };
        const secondBody = createReceiptMock.mock.calls[1]![1] as { idempotency_key: string };
        expect(firstBody.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        expect(secondBody.idempotency_key).toBe(firstBody.idempotency_key);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("uses a manual warehouse slug when warehouse:read is absent", () => {
        heldPermissions.delete("warehouse:read");
        renderDialog();
        expect(screen.getByLabelText("Slug gudang RM")).toBeDefined();
        expect(warehouseListMock).not.toHaveBeenCalled();
    });

    test("Escape closes the described dialog", async () => {
        const { onOpenChange } = renderDialog();
        expect(screen.getByText(/posting stok RM/i)).toBeDefined();
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });
});
