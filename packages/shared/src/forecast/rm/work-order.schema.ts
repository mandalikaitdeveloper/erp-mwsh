import { z } from "zod";
import { RM_WORK_ORDER_PRIORITY, RMWorkOrderChangeType, RMWorkOrderStatus } from "../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { WorkOrderQuantitySchema } from "./rm-forecast.numeric.js";

export const RequestRmWorkOrderCorrectionSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  quantity: WorkOrderQuantitySchema.nullable(),
  reason: z.string().trim().max(500).nullable().optional(),
  expected_version: z.number().int().nonnegative(),
});
export type RequestRmWorkOrderCorrectionDTO = z.input<typeof RequestRmWorkOrderCorrectionSchema>;

export const RequestRmWorkOrderSaveSchema = z.object({
  item_id: z.guid(), month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100), work_order_quantity: WorkOrderQuantitySchema,
  expected_work_order_id: z.number().int().positive().nullable(), expected_version: z.number().int().nonnegative(),
});
export type RequestRmWorkOrderSaveDTO = z.input<typeof RequestRmWorkOrderSaveSchema>;

export const RequestRmWorkOrderApproveSchema = z.object({
  item_id: z.guid(), month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100), work_order_id: z.number().int().positive(),
  expected_version: z.number().int().positive(),
});
export type RequestRmWorkOrderApproveDTO = z.input<typeof RequestRmWorkOrderApproveSchema>;

export const QueryRmWorkOrderResetSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  work_order_id: zQueryNumber.pipe(z.number().int().positive()),
  expected_version: zQueryNumber.pipe(z.number().int().positive()),
});
export type QueryRmWorkOrderResetDTO = z.infer<typeof QueryRmWorkOrderResetSchema>;

export const ParamRmWorkOrderHistorySchema = z.object({ item_id: z.guid() });
export type ParamRmWorkOrderHistoryDTO = z.infer<typeof ParamRmWorkOrderHistorySchema>;

export const QueryRmWorkOrderHistorySchema = withListWindow(z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).optional(),
}));
export type QueryRmWorkOrderHistoryDTO = z.infer<typeof QueryRmWorkOrderHistorySchema>;

export const RMWorkOrderChangeTypeSchema = z.enum(RMWorkOrderChangeType);
export type RMWorkOrderChangeTypeDTO = z.infer<typeof RMWorkOrderChangeTypeSchema>;

export const ResponseRmWorkOrderHistorySchema = z.object({
  id: z.string(),
  work_order_id: z.number().int().positive().nullable(),
  type: RMWorkOrderChangeTypeSchema,
  // `priority`: the two values of a PRIORITY_UPDATED row (recommendation-approval data.md → RMWorkOrderChange).
  before: z.object({
    quantity: z.number().nullable().optional(), status: z.enum(RMWorkOrderStatus).optional(),
    version: z.number().int().nonnegative().optional(), reason: z.string().nullable().optional(),
    priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
  }).nullable(),
  after: z.object({
    priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
    quantity: z.number().nullable().optional(), status: z.enum(RMWorkOrderStatus).optional(),
    version: z.number().int().nonnegative().optional(), approved_by: z.string().nullable().optional(),
    approved_at: z.string().nullable().optional(), deleted: z.boolean().optional(),
    supplier_slug: z.string().optional(), po_slug: z.string().optional(), rm_slug: z.string().optional(), allocated_qty: z.number().optional(),
    reason: z.string().nullable().optional(),
  }),
  reason: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
});
export type ResponseRmWorkOrderHistoryDTO = z.infer<typeof ResponseRmWorkOrderHistorySchema>;

export const ResponseRmWorkOrderSchema = z.object({
  id: z.number().int().positive().nullable(),
  version: z.number().int().positive().nullable(),
  status: z.enum(RMWorkOrderStatus).nullable(),
  quantity: z.number().nonnegative().nullable(),
  approved_by: z.string().nullable(),
  approved_at: zDate.nullable(),
  correction: z.object({
    quantity: z.number().nonnegative().nullable(), reason: z.string().nullable(),
    version: z.number().int().nonnegative(), updated_by: z.string().nullable(), updated_at: zDate.nullable(),
  }).nullable(),
});
export type ResponseRmWorkOrderDTO = z.infer<typeof ResponseRmWorkOrderSchema>;
