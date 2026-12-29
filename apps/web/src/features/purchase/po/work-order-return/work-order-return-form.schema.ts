import {
    RequestPurchaseOrderWorkOrderReturnSchema,
    type RequestPurchaseOrderWorkOrderReturnDTO,
    type RequestPurchaseOrderWorkOrderReturnPreviewDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";

/** The body of the write without the key: the hook adds one key per dialog open. */
export type WorkOrderReturnBody = Omit<RequestPurchaseOrderWorkOrderReturnDTO, "idempotency_key">;

/**
 * The form schema is the two fields of the shared request: its trim, minimum, maximum, and messages are the only rules (FF01, FF02).
 * UX only: the server validates the same body (FA01).
 */
export const WorkOrderReturnFormSchema = RequestPurchaseOrderWorkOrderReturnSchema.pick({ work_order_ids: true, reason: true });
/** The form keeps the wire field names; the reason is always a string. */
export type WorkOrderReturnFormValues = { work_order_ids: number[]; reason: string };

/**
 * The limit of the textarea, read from the shared field: the textarea and the validation have one source (FF02).
 * The shared reason is a pipe (control text removal, then the string rules): the limit is on the output string of the pipe.
 */
export const WORK_ORDER_RETURN_REASON_MAX_LENGTH: number | undefined = RequestPurchaseOrderWorkOrderReturnSchema.shape.reason.out.maxLength ?? undefined;

/** The ids in ascending order: one set of checkboxes is one payload text, so a re-check keeps the key (U16). */
const sortedIds = (ids: readonly number[]): number[] => [...ids].sort((left, right) => left - right);

/** The wire body of the write: the version of the draft the dialog read, the sorted WO ids, and the trimmed reason. */
export const toWorkOrderReturnRequest = (values: WorkOrderReturnFormValues, expectedVersion: number): WorkOrderReturnBody => ({
    expected_version: expectedVersion,
    work_order_ids: sortedIds(values.work_order_ids),
    reason: values.reason.trim(),
});

/** The wire body of the preview; `null` while no WO is checked (nothing to preview). */
export const toWorkOrderReturnPreviewInput = (ids: readonly number[], expectedVersion: number): RequestPurchaseOrderWorkOrderReturnPreviewDTO | null =>
    ids.length === 0 ? null : { expected_version: expectedVersion, work_order_ids: sortedIds(ids) };
