import { describe, expect, test } from "vitest";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    CancelFormSchema,
    cancelBuckets,
    cancelLineLimit,
    canCancelRemainder,
    distributeAllocationFirst,
    sumQuantities,
    toCancelRequest,
    type CancelFormValues,
} from "@/features/purchase/po/components/actions/cancel-dialog.schema";
import { buildItemLine, fullDraftPoFixture } from "./fixtures";

const allocation = (work_order_id: number, active_qty: number) => ({
    work_order_id, month: 12, year: 2026, approved_qty: 100, allocated_qty: 100, cancelled_qty: 0, active_qty,
});

// T17 (BR5, DC1): a PO detail as the server sends it, with the PO-level map `cancel_capacity` when given.
const detailWith = (cancelCapacity?: ResponsePurchaseOrderDTO["cancel_capacity"]): ResponsePurchaseOrderDTO => ResponsePurchaseOrderSchema.parse({
    ...fullDraftPoFixture,
    status: "ORDERED",
    items: [{ ...buildItemLine({ slug: "poi-a", qty: 3, price: 1 }), open_qty: 1, allocations: [allocation(41, 0.33), allocation(42, 0.5)] }],
    ...(cancelCapacity === undefined ? {} : { cancel_capacity: cancelCapacity }),
});

const row = (item_slug: string, buckets: Array<[number, number]>, manual: number) => ({
    item_slug,
    cancel_qty: sumQuantities([...buckets.map(([, qty]) => qty), manual]),
    allocation_cancellations: buckets.map(([work_order_id, cancel_qty]) => ({ work_order_id, cancel_qty })),
    manual_cancel_qty: manual,
});

describe("cancel form schema and converter (T17, BR9, BR16, FF01, FF02)", () => {
    test("AC33 (3): the form accepts a row at 0.5 and a row at 0; the converter keeps only the 0.5 entry with the LINE marker", () => {
        const values: CancelFormValues = {
            expected_version: 3,
            reason: "Kurangi",
            cancellations: [row("poi-a", [[41, 0.5], [42, 0]], 0), row("poi-b", [], 0)],
        };
        expect(CancelFormSchema.safeParse(values).success).toBe(true);
        expect(toCancelRequest(values, [{ slug: "poi-a", open_qty: 3 }, { slug: "poi-b", open_qty: 2 }])).toEqual({
            expected_version: 3,
            reason: "Kurangi",
            cancellations: [{
                item_slug: "poi-a", cancel_qty: 0.5, allocation_cancellations: [{ work_order_id: 41, cancel_qty: 0.5 }], manual_cancel_qty: 0, cancel_unit: "LINE",
            }],
        });
    });

    test("the form keeps the shared reason and version rules", () => {
        const values: CancelFormValues = { expected_version: 0, reason: "  ", cancellations: [row("poi-a", [], 1)] };
        const result = CancelFormSchema.safeParse(values);
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual(expect.arrayContaining([
            ["reason", "Catatan pembatalan wajib diisi"],
            ["expected_version", expect.any(String)],
        ]));
    });

    test("a row whose buckets do not add up to its total fails on the manual bucket", () => {
        const values: CancelFormValues = {
            expected_version: 3, reason: "Kurangi",
            cancellations: [{ item_slug: "poi-a", cancel_qty: 0.3, allocation_cancellations: [{ work_order_id: 41, cancel_qty: 0.1 }], manual_cancel_qty: 0.1 }],
        };
        const result = CancelFormSchema.safeParse(values);
        expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
            ["cancellations.0.manual_cancel_qty", "Distribusi pembatalan harus sama dengan qty batal"],
        ]);
    });

    test("AC12, AC32: a close (total = open) sends the empty split; a partial cancel keeps its non-zero buckets", () => {
        const close: CancelFormValues = { expected_version: 2, reason: "Tutup", cancellations: [row("poi-a", [[41, 0.1]], 0.2)] };
        expect(toCancelRequest(close, [{ slug: "poi-a", open_qty: 0.3 }]).cancellations).toEqual([
            { item_slug: "poi-a", cancel_qty: 0.3, allocation_cancellations: [], manual_cancel_qty: 0, cancel_unit: "LINE" },
        ]);
        expect(toCancelRequest(close, [{ slug: "poi-a", open_qty: 0.4 }]).cancellations).toEqual([
            { item_slug: "poi-a", cancel_qty: 0.3, allocation_cancellations: [{ work_order_id: 41, cancel_qty: 0.1 }], manual_cancel_qty: 0.2, cancel_unit: "LINE" },
        ]);
    });

    test("the converter refuses a body that the shared request schema refuses", () => {
        const values: CancelFormValues = { expected_version: 2, reason: "Kurangi", cancellations: [row("poi-a", [], 0)] };
        expect(() => toCancelRequest(values, [{ slug: "poi-a", open_qty: 1 }])).toThrow();
    });
});

describe("cancel rooms (T17, BR5, BR13, DC1)", () => {
    test("AC32: bucket sums add whole cents, never float noise", () => {
        expect(sumQuantities([0.1, 0.2])).toBe(0.3);
        expect(sumQuantities([0.01, 0.01, 0.01])).toBe(0.03);
    });

    test("AC9: the bucket room is the map value in the line unit, never a conversion of active_qty", () => {
        const po = detailWith({ "poi-a": { room_qty: 1, allocations: { "41": 1 } } });
        expect(cancelBuckets(po, po.items![0]!)).toEqual([{ work_order_id: 41, month: 12, year: 2026, room: 1 }]);
    });

    test("AC33 (1): without the map (an old API) no allocation gets a bucket and the limit is open_qty", () => {
        const po = detailWith();
        const item = po.items![0]!;
        expect(cancelBuckets(po, item)).toEqual([]);
        expect(cancelLineLimit(po, item)).toEqual({ kind: "open", qty: 1 });
        expect(canCancelRemainder(po, item)).toBe(false);
    });

    test("AC26: the room limits the total, and the remainder close is on only when the room equals open", () => {
        const short = detailWith({ "poi-a": { room_qty: 0.4, allocations: {} } });
        expect(cancelLineLimit(short, short.items![0]!)).toEqual({ kind: "room", qty: 0.4 });
        expect(canCancelRemainder(short, short.items![0]!)).toBe(false);
        const full = detailWith({ "poi-a": { room_qty: 1, allocations: {} } });
        expect(canCancelRemainder(full, full.items![0]!)).toBe(true);
    });

    test("AC9 case 1: allocation first fills the room of each bucket, then the manual bucket", () => {
        expect(distributeAllocationFirst(1, [{ work_order_id: 41, room: 1 }])).toEqual({
            allocation_cancellations: [{ work_order_id: 41, cancel_qty: 1 }], manual_cancel_qty: 0,
        });
        expect(distributeAllocationFirst(0.3, [{ work_order_id: 41, room: 0.1 }, { work_order_id: 42, room: 0 }])).toEqual({
            allocation_cancellations: [{ work_order_id: 41, cancel_qty: 0.1 }, { work_order_id: 42, cancel_qty: 0 }], manual_cancel_qty: 0.2,
        });
    });
});
