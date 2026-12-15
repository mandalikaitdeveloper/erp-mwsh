// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderReceiptHistory, type PurchaseOrderReceiptDTO } from "@/features/purchase/po/components/po-receipt-history";
import { wireItemFields } from "../../../qc/qc.fixtures";

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => false, hasAny: () => false, hasAll: () => false }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

type Item = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number]["items"][number];

const itemFields = wireItemFields({ sku: "SHR-10", name: "Shrink 10", unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } });

const baseItem = (overrides: Record<string, unknown> = {}): Item =>
    ({
        slug: "receipt-item-a",
        po_item_slug: "po-item-a",
        ...itemFields,
        item_unit_qty: 1500,
        type: "RECEIPT",
        qty: 3,
        missing_qty: 0,
        over_receipt_reason: null,
        reversal_reason: null,
        reversal_of_item_slug: null,
        reversed_by_item_slug: null,
        is_reversible: true,
        created_by: "a@test.local",
        created_at: new Date("2026-12-01"),
        ...overrides,
    }) as unknown as Item;

const receiptOf = (items: Item[]): PurchaseOrderReceiptDTO => ({
    slug: "receipt-a",
    receipt_number: "RCV-202612-0001",
    type: "RECEIPT",
    warehouse: { slug: "wh-qc", name: "Gudang QC" },
    receipt_date: new Date("2026-12-01"),
    original_receipt_slug: null,
    created_by: "a@test.local",
    created_at: new Date("2026-12-01"),
    items,
});

describe("PurchaseOrderReceiptHistory item rows (AC35 PO detail part)", () => {
    test("shows SKU, name with chip, line unit, and the item unit equivalent; reads no rm", () => {
        render(<PurchaseOrderReceiptHistory receipts={[receiptOf([baseItem()])]} canReverse={false} onReverse={vi.fn()} />);
        expect(screen.getByText("SHR-10")).toBeDefined();
        expect(screen.getByText(/Shrink 10/)).toBeDefined();
        expect(screen.getByText("RM")).toBeDefined();
        expect(screen.getByText(/3 ROLL/)).toBeDefined();
        expect(screen.getByText("= 1.500 PCS")).toBeDefined();
    });

    test("shows the missing quantity and the count correction in the line unit with the equivalent", () => {
        const item = baseItem({ missing_qty: 1, count_adjustment_qty: -2 });
        render(<PurchaseOrderReceiptHistory receipts={[receiptOf([item])]} canReverse={false} onReverse={vi.fn()} />);
        const line = (prefix: string) => screen.getByText((_, el) => el?.tagName === "P" && (el.textContent ?? "").startsWith(prefix));
        expect(line("Qty Kurang:").textContent).toContain("1 ROLL= 500 PCS");
        expect(line("Koreksi hitung QC:").textContent).toContain("-2 ROLL= -1.000 PCS");
    });

    test("the reverse button label names the item and passes the row", () => {
        const onReverse = vi.fn();
        const item = baseItem();
        const receipt = receiptOf([item]);
        render(<PurchaseOrderReceiptHistory receipts={[receipt]} canReverse onReverse={onReverse} />);
        fireEvent.click(screen.getByRole("button", { name: "Batalkan penerimaan Shrink 10" }));
        expect(onReverse).toHaveBeenCalledWith({ receipt, item });
    });
});
