/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => false }),
}));

import { PurchaseOrderReceiptHistory } from "@/features/purchase/po/components/po-receipt-history";

type Item = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];
type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];

const poItems = [
    { slug: "g1", rm: { item_kind: "GENERAL" } },
    { slug: "r1", rm: { item_kind: "ROLE" } },
] as unknown as Item[]; // reason: the history reads slug and item_kind only

const receipt = (slug: string, number: string, type: "RECEIPT" | "REVERSAL", poItemSlug: string, reversible = true): Receipt => ({
    slug, receipt_number: number, type, warehouse: poItemSlug === "g1" ? null : { slug: "wh", name: "Gudang RM" },
    receipt_date: new Date("2026-11-16"), original_receipt_slug: null, created_by: "a@test.local", created_at: new Date("2026-11-16"),
    items: [{
        slug: `${slug}-i`, po_item_slug: poItemSlug, rm: { slug: "x", code: null, name: poItemSlug === "g1" ? "Kertas A4" : "Alkohol", uom: "pcs" },
        type, qty: 3, missing_qty: 0, over_receipt_reason: null, reversal_reason: null, reversal_of_item_slug: null,
        reversed_by_item_slug: null, is_reversible: reversible, created_by: "a@test.local", created_at: new Date("2026-11-16"),
    }],
});

describe("PurchaseOrderReceiptHistory general receipts (IM25)", () => {
    test("a general receipt shows Tanpa QC and one receipt-level Batalkan penerimaan action", () => {
        const general = receipt("rcv-g", "RCV-G", "RECEIPT", "g1");
        const onReverseGeneral = vi.fn();
        render(<PurchaseOrderReceiptHistory receipts={[general]} canReverse onReverse={vi.fn()} poItems={poItems} onReverseGeneral={onReverseGeneral} />);

        expect(screen.getByText("Tanpa QC")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Batalkan penerimaan RCV-G" }));
        expect(onReverseGeneral).toHaveBeenCalledWith(general);
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan Kertas A4" })).toBeNull();
    });

    test("a role receipt keeps the per-item reversal and shows no Tanpa QC", () => {
        const onReverse = vi.fn();
        const role = receipt("rcv-r", "RCV-R", "RECEIPT", "r1");
        render(<PurchaseOrderReceiptHistory receipts={[role]} canReverse onReverse={onReverse} poItems={poItems} onReverseGeneral={vi.fn()} />);

        expect(screen.queryByText("Tanpa QC")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Batalkan penerimaan Alkohol" }));
        expect(onReverse).toHaveBeenCalledWith({ receipt: role, item: role.items[0] });
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan RCV-R" })).toBeNull();
    });

    test("no action without the reverse key, for a reversed receipt, or for a REVERSAL row", () => {
        const { rerender } = render(<PurchaseOrderReceiptHistory receipts={[receipt("a", "RCV-A", "RECEIPT", "g1")]} canReverse={false} onReverse={vi.fn()} poItems={poItems} onReverseGeneral={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan RCV-A" })).toBeNull();

        rerender(<PurchaseOrderReceiptHistory receipts={[receipt("a", "RCV-A", "RECEIPT", "g1", false)]} canReverse onReverse={vi.fn()} poItems={poItems} onReverseGeneral={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan RCV-A" })).toBeNull();

        rerender(<PurchaseOrderReceiptHistory receipts={[receipt("a", "RCV-A", "REVERSAL", "g1")]} canReverse onReverse={vi.fn()} poItems={poItems} onReverseGeneral={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Batalkan penerimaan RCV-A" })).toBeNull();
    });
});
