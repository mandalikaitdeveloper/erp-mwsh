import { z } from "zod";
import { hasMaxDecimals } from "@erp/shared/lib/decimal";
import {
    PurchaseOrderCancellationSchema,
    RequestPurchaseOrderSchema,
    type RequestPurchaseOrderDTO,
    type ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";

// D9 (docs/modules/purchase/po-cancel-allocation-unit/ui.md → Forms): every quantity of the dialog is in the PO line unit.

type PurchaseOrderCancelBody = Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">>;
type PurchaseOrderLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];

/** Whole hundredths: the dialog adds and compares quantities in cents (BR9, AC32). */
export const toCents = (value: number): number => Math.round(value * 100);
export const sumQuantities = (values: readonly number[]): number => values.reduce((sum, value) => sum + toCents(value), 0) / 100;

// A form row may hold 0 in its total and in each bucket; the converter drops them before the shared request schema.
const FormQuantitySchema = z.number("Qty tidak valid").finite("Qty tidak valid").min(0, "Qty tidak boleh negatif").max(1_000_000_000, "Qty terlalu besar").refine(hasMaxDecimals(2), "Maksimal 2 angka desimal");
const CancelFormRowSchema = PurchaseOrderCancellationSchema.extend({
    cancel_qty: FormQuantitySchema,
    allocation_cancellations: z.array(z.object({ work_order_id: z.number().int().positive(), cancel_qty: FormQuantitySchema })),
    // BR9: the Manual bucket has the same two-decimal rule; a value like 0.125 never rounds into a close.
    manual_cancel_qty: FormQuantitySchema,
});

/** The message of a typed quantity that the form quantity schema refuses (below 0, over two decimals), or null (BR9, DS-O04). */
export const quantityMessage = (value: number): string | null => {
    const parsed = FormQuantitySchema.safeParse(value);
    return parsed.success ? null : parsed.error.issues[0]?.message ?? "Qty tidak valid";
};

/** True when every typed value of the row passes the form quantity schema; a row with another value is never a close (BR9). */
export const rowHasValidQuantities = (row: { cancel_qty: number; manual_cancel_qty: number; allocation_cancellations: ReadonlyArray<{ cancel_qty: number }> }): boolean =>
    [row.cancel_qty, row.manual_cancel_qty, ...row.allocation_cancellations.map((entry) => entry.cancel_qty)].every((value) => quantityMessage(value) === null);

// `reason` and `expected_version` keep the rules of the shared request schema; only the rows are form-specific.
export const CancelFormSchema = RequestPurchaseOrderSchema.pick({ expected_version: true, reason: true }).required().extend({
    cancellations: z.array(CancelFormRowSchema).min(1),
}).superRefine(({ cancellations }, ctx) => {
    cancellations.forEach((row, index) => {
        const buckets = sumQuantities([...row.allocation_cancellations.map((entry) => entry.cancel_qty), row.manual_cancel_qty]);
        if (toCents(buckets) !== toCents(row.cancel_qty)) {
            ctx.addIssue({ code: "custom", path: ["cancellations", index, "manual_cancel_qty"], message: "Distribusi pembatalan harus sama dengan qty batal" });
        }
    });
});
export type CancelFormValues = z.input<typeof CancelFormSchema>;

/**
 * The request body: rows at 0 and zero allocation entries are left out, a close (total = open) sends the empty split
 * (BR9), and every row carries the marker `cancel_unit: "LINE"` (BR16). The shared request schema checks the result.
 */
export function toCancelRequest(values: CancelFormValues, lines: ReadonlyArray<{ slug: string; open_qty: number }>): PurchaseOrderCancelBody {
    const openOf = new Map(lines.map((line) => [line.slug, line.open_qty]));
    const cancellations = values.cancellations.filter((row) => toCents(row.cancel_qty) > 0).map((row) => {
        const open = openOf.get(row.item_slug);
        const close = open !== undefined && toCents(open) === toCents(row.cancel_qty);
        return {
            item_slug: row.item_slug,
            cancel_qty: row.cancel_qty,
            allocation_cancellations: close ? [] : row.allocation_cancellations.filter((entry) => toCents(entry.cancel_qty) > 0),
            manual_cancel_qty: close ? 0 : row.manual_cancel_qty,
            cancel_unit: "LINE" as const,
        };
    });
    const body = RequestPurchaseOrderSchema.parse({ expected_version: values.expected_version, reason: values.reason, cancellations });
    return { expected_version: values.expected_version, reason: body.reason ?? values.reason, cancellations: body.cancellations ?? cancellations };
}

export type CancelBucket = { work_order_id: number; month: number; year: number; room: number };

/**
 * The one room function of the allocation buckets (BR5, DC1): the room is `active_line_qty` from the PO-level map, in
 * the line unit. An allocation without its key (an old API) gets no bucket. It never converts `active_qty`.
 */
export function cancelBuckets(po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine): CancelBucket[] {
    const rooms = po.cancel_capacity?.[line.slug]?.allocations;
    if (!rooms) return [];
    return line.allocations.flatMap((allocation) => {
        const room = rooms[String(allocation.work_order_id)];
        return room === undefined ? [] : [{ work_order_id: allocation.work_order_id, month: allocation.month, year: allocation.year, room }];
    });
}

/** The line room `cancel_room_qty`, or null when the map or its line key is absent (room unknown, BR13). */
export const lineCancelRoom = (po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine): number | null =>
    po.cancel_capacity?.[line.slug]?.room_qty ?? null;

/** The bound of the typed total: the room when known, else `open_qty` (the server decides, BR13). */
export function cancelLineLimit(po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine): { kind: "room" | "open"; qty: number } {
    const room = lineCancelRoom(po, line);
    return room === null ? { kind: "open", qty: line.open_qty } : { kind: "room", qty: room };
}

/** "Batalkan sisa" is on only when the known room equals `open_qty` (BR13). */
export function canCancelRemainder(po: ResponsePurchaseOrderDTO, line: PurchaseOrderLine): boolean {
    const room = lineCancelRoom(po, line);
    return room !== null && line.open_qty > 0 && toCents(room) === toCents(line.open_qty);
}

/** Fill each bucket up to its room before the rest goes to the manual bucket, in cents. */
export function distributeAllocationFirst(
    target: number,
    buckets: ReadonlyArray<{ work_order_id: number; room: number }>,
): { allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }>; manual_cancel_qty: number } {
    let remaining = toCents(target);
    const allocation_cancellations = buckets.map((bucket) => {
        const take = Math.max(0, Math.min(toCents(bucket.room), remaining));
        remaining -= take;
        return { work_order_id: bucket.work_order_id, cancel_qty: take / 100 };
    });
    return { allocation_cancellations, manual_cancel_qty: Math.max(0, remaining) / 100 };
}
