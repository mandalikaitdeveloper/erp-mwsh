import { describe, expect, it } from "vitest";
import { PurchaseOrderFormSchema } from "@/features/purchase/po/components/form/po.form.schema";
import { cutAllocationsToOrdered, toPurchaseOrderRequest } from "@/features/purchase/po/components/form/po-form-payload";
import { ITEM_SHR10, UNIT_PCS } from "../fixtures";

const line = (orderedQty: string, allocations: { work_order_id: number; allocated_qty: string }[]) => ({
    supplier_slug: "sup", po_date: "2026-10-13", currency: "IDR" as const,
    items: [{
        item_id: ITEM_SHR10, unit_id: UNIT_PCS, ordered_qty: orderedQty, manual_qty: "0", unit_price: "10", allocations,
        sync_master_price: false, override_reason: "", manual_reason: "Sebagian",
    }],
});

const build = (orderedQty: string, allocations: { work_order_id: number; allocated_qty: string }[]) => {
    const parsed = PurchaseOrderFormSchema.parse(line(orderedQty, allocations));
    return (toPurchaseOrderRequest(parsed).items ?? [])[0]!;
};

describe("PO line below its Work Order allocation", () => {
    it("cuts a single allocation down to the ordered quantity", () => {
        const item = build("50000", [{ work_order_id: 1, allocated_qty: "500000" }]);
        expect(item.allocations).toEqual([{ work_order_id: 1, allocated_qty: 50000 }]);
        expect(item.manual_qty).toBe(0);
        expect(item.ordered_qty).toBe(50000);
    });

    it("cuts the newest Work Order first", () => {
        const wos = [{ work_order_id: 7, allocated_qty: "30" }, { work_order_id: 9, allocated_qty: "40" }];
        const item = build("50", wos);
        expect(item.allocations).toEqual([{ work_order_id: 7, allocated_qty: 30 }, { work_order_id: 9, allocated_qty: 20 }]);
        expect(item.manual_qty).toBe(0);
    });

    it("drops an allocation that reaches 0", () => {
        const wos = [{ work_order_id: 7, allocated_qty: "30" }, { work_order_id: 9, allocated_qty: "40" }];
        const item = build("20", wos);
        expect(item.allocations).toEqual([{ work_order_id: 7, allocated_qty: 20 }]);
        expect(item.manual_qty).toBe(0);
    });

    it("keeps allocations and the manual quantity when ordered is not below the allocation", () => {
        const wos = [{ work_order_id: 7, allocated_qty: "30" }, { work_order_id: 9, allocated_qty: "40" }];
        expect(build("70", wos)).toMatchObject({ allocations: [{ work_order_id: 7, allocated_qty: 30 }, { work_order_id: 9, allocated_qty: 40 }], manual_qty: 0 });
        expect(build("75", wos)).toMatchObject({ allocations: [{ work_order_id: 7, allocated_qty: 30 }, { work_order_id: 9, allocated_qty: 40 }], manual_qty: 5 });
    });

    it("does not drift on 2-decimal quantities", () => {
        const cut = cutAllocationsToOrdered([{ work_order_id: 1, allocated_qty: 0.1 }, { work_order_id: 2, allocated_qty: 0.2 }], 0.3);
        expect(cut).toEqual([{ work_order_id: 1, allocated_qty: 0.1 }, { work_order_id: 2, allocated_qty: 0.2 }]);
        expect(cutAllocationsToOrdered([{ work_order_id: 1, allocated_qty: 0.1 }, { work_order_id: 2, allocated_qty: 0.2 }], 0.15))
            .toEqual([{ work_order_id: 1, allocated_qty: 0.1 }, { work_order_id: 2, allocated_qty: 0.05 }]);
    });

    it("the form schema no longer blocks Qty Pesan below the allocation", () => {
        const result = PurchaseOrderFormSchema.safeParse(line("20", [{ work_order_id: 1, allocated_qty: "30" }]));
        expect(result.error?.issues.map((issue) => issue.message) ?? []).not.toContain("Qty Pesan tidak boleh lebih kecil dari total alokasi Work Order");
        expect(result.success).toBe(true);
    });
});
