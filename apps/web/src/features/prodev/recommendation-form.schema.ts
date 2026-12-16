import { z } from "zod";
import {
    RequestProdevCorrectionsSchema,
    type RequestProdevCorrectionsDTO,
} from "@erp/shared/prodev/recommendation.schema";
import {
    RequestProdevWorkOrderUpsertSchema,
    type RequestProdevWorkOrderUpsertDTO,
} from "@erp/shared/prodev/work-order.schema";
import { MAX_PRODEV_ROWS } from "@erp/shared/prodev/prodev.fields";

// The text fields take a decimal comma or point; the wire body takes numbers.
const toNumber = (text: string) => Number(text.trim().replace(",", "."));

const CorrectionRowRule = RequestProdevCorrectionsSchema.shape.rows.element.shape;
const WorkOrderRowRule = RequestProdevWorkOrderUpsertSchema.shape.rows.element.shape;
const TargetRule = CorrectionRowRule.quantity.unwrap();
const QuantityRule = WorkOrderRowRule.quantity;

/** Adds the issues of a shared numeric rule on the text field of one row. */
function addRuleIssues(rule: z.ZodType<number>, text: string, ctx: z.RefinementCtx, path: (string | number)[]) {
    const result = rule.safeParse(toNumber(text));
    if (result.success) return;
    for (const issue of result.error.issues) ctx.addIssue({ code: "custom", path, message: issue.message });
}

/* ─── Corrections (bulk target per component item) ─────────────────────────── */

const CorrectionFormRowSchema = z.object({
    item_id: CorrectionRowRule.item_id,
    // Display only; the wire body takes the item id.
    sku: z.string(),
    name: z.string(),
    // An empty text clears the target.
    quantity: z.string(),
    reason: z.string().max(500, "Alasan maksimal 500 karakter"),
    // 0 means no correction exists yet (BR22).
    version: CorrectionRowRule.version,
});

export const CorrectionsFormSchema = RequestProdevCorrectionsSchema.extend({
    rows: z
        .array(CorrectionFormRowSchema)
        .min(1, "Pilih minimal 1 material")
        .max(MAX_PRODEV_ROWS, "Maksimal 100 material sekali koreksi")
        .superRefine((rows, ctx) => {
            rows.forEach((row, index) => {
                const text = row.quantity.trim();
                if (text === "") return;
                const path = [index, "quantity"];
                if (!Number.isFinite(toNumber(text))) {
                    ctx.addIssue({ code: "custom", path, message: "Target harus berupa angka" });
                    return;
                }
                addRuleIssues(TargetRule, text, ctx, path);
            });
        }),
});

export type CorrectionsFormValues = z.input<typeof CorrectionsFormSchema>;

/** Form values → body. Call after `CorrectionsFormSchema` accepted the values. */
export function toCorrectionsRequest(values: CorrectionsFormValues): RequestProdevCorrectionsDTO {
    return {
        rows: values.rows.map((row) => ({
            item_id: row.item_id,
            quantity: row.quantity.trim() === "" ? null : toNumber(row.quantity),
            reason: row.reason.trim() || null,
            version: row.version,
        })),
    };
}

/* ─── Draft Work Orders (bulk upsert) ──────────────────────────────────────── */

const WorkOrderFormRowSchema = z.object({
    item_id: WorkOrderRowRule.item_id,
    sku: z.string(),
    name: z.string(),
    quantity: z.string(),
    // The DRAFT Work Order of this item and period that the user read, or null for a new one (BR18).
    expected_work_order_id: WorkOrderRowRule.expected_work_order_id,
    expected_version: WorkOrderRowRule.expected_version,
});

// The key is not a form field: `useFormProdevWorkOrder` adds one `idempotency_key` per dialog open (FS10).
export const WorkOrderFormSchema = RequestProdevWorkOrderUpsertSchema.omit({ idempotency_key: true }).extend({
    rows: z
        .array(WorkOrderFormRowSchema)
        .min(1, "Pilih minimal 1 material")
        .max(MAX_PRODEV_ROWS, "Maksimal 100 material sekali simpan")
        .superRefine((rows, ctx) => {
            rows.forEach((row, index) => {
                const path = [index, "quantity"];
                if (row.quantity.trim() === "") {
                    ctx.addIssue({ code: "custom", path, message: "Kuantitas wajib diisi" });
                    return;
                }
                if (!Number.isFinite(toNumber(row.quantity))) {
                    ctx.addIssue({ code: "custom", path, message: "Kuantitas harus berupa angka" });
                    return;
                }
                addRuleIssues(QuantityRule, row.quantity, ctx, path);
            });
        }),
});

export type WorkOrderFormValues = z.input<typeof WorkOrderFormSchema>;

export interface WorkOrderPeriod {
    month: number;
    year: number;
}

/** Form values and the chosen period → body without the key (the hook adds `idempotency_key`). */
export function toWorkOrderRequest(
    values: WorkOrderFormValues,
    period: WorkOrderPeriod,
): Omit<RequestProdevWorkOrderUpsertDTO, "idempotency_key"> {
    return {
        rows: values.rows.map((row) => ({
            item_id: row.item_id,
            month: period.month,
            year: period.year,
            quantity: toNumber(row.quantity),
            expected_work_order_id: row.expected_work_order_id,
            expected_version: row.expected_version,
        })),
    };
}
