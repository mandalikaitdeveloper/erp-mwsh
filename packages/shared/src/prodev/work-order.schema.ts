import { z } from "zod";
import { WorkOrderQuantitySchema } from "../forecast/rm/rm-forecast.numeric.js";
import { MAX_PRODEV_ROWS, prodevItemId, prodevMonth, prodevVersion, prodevYear } from "./prodev.fields.js";

const workOrderId = z.number().int().positive();

// Upsert of DRAFT Prodev Work Orders (BR18). A new row sends null for both expected fields;
// a row that changes a Work Order sends its id and version, so a stale row returns 409.
const UpsertRowSchema = z.object({
  item_id: prodevItemId,
  month: prodevMonth,
  year: prodevYear,
  quantity: WorkOrderQuantitySchema.gt(0, "Kuantitas harus lebih dari 0"),
  expected_work_order_id: workOrderId.nullable(),
  expected_version: prodevVersion.nullable(),
}).strict().superRefine((row, ctx) => {
  if ((row.expected_work_order_id === null) !== (row.expected_version === null)) {
    ctx.addIssue({ code: "custom", path: ["expected_version"], message: "Work Order dan versinya harus diisi bersama" });
  }
});

export const RequestProdevWorkOrderUpsertSchema = z.object({
  // One key per dialog open: a replay returns the first result (S11).
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  rows: z.array(UpsertRowSchema)
    .min(1, "Pilih minimal 1 material")
    .max(MAX_PRODEV_ROWS, "Maksimal 100 material sekali simpan")
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();
      rows.forEach((row, index) => {
        const key = `${row.item_id}|${row.year}|${row.month}`;
        if (seen.has(key)) ctx.addIssue({ code: "custom", path: [index, "item_id"], message: "Material dan periode tidak boleh duplikat" });
        seen.add(key);
      });
    }),
}).strict();
export type RequestProdevWorkOrderUpsertDTO = z.input<typeof RequestProdevWorkOrderUpsertSchema>;

// Results follow the request order.
export const ResponseProdevWorkOrderUpsertSchema = z.object({
  results: z.array(z.object({
    item_id: z.guid(),
    month: prodevMonth,
    year: prodevYear,
    work_order_id: workOrderId,
    version: prodevVersion,
    status: z.literal("DRAFT"),
    quantity: z.number().finite().nonnegative(),
    action: z.enum(["CREATED", "UPDATED"]),
  })),
});
export type ResponseProdevWorkOrderUpsertDTO = z.infer<typeof ResponseProdevWorkOrderUpsertSchema>;

// Discard of DRAFT Prodev Work Orders (BR20); an APPROVED one returns 409.
export const RequestProdevWorkOrderDiscardSchema = z.object({
  rows: z.array(z.object({
    work_order_id: workOrderId,
    expected_version: prodevVersion,
  }).strict())
    .min(1, "Pilih minimal 1 Work Order")
    .max(MAX_PRODEV_ROWS, "Maksimal 100 Work Order sekali hapus")
    .superRefine((rows, ctx) => {
      const seen = new Set<number>();
      rows.forEach((row, index) => {
        if (seen.has(row.work_order_id)) ctx.addIssue({ code: "custom", path: [index, "work_order_id"], message: "Work Order tidak boleh duplikat" });
        seen.add(row.work_order_id);
      });
    }),
}).strict();
export type RequestProdevWorkOrderDiscardDTO = z.input<typeof RequestProdevWorkOrderDiscardSchema>;

export const ResponseProdevWorkOrderDiscardSchema = z.object({
  discarded_count: z.number().int().nonnegative(),
  work_order_ids: z.array(workOrderId),
});
export type ResponseProdevWorkOrderDiscardDTO = z.infer<typeof ResponseProdevWorkOrderDiscardSchema>;
