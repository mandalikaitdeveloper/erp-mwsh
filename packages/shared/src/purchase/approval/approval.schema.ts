import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import {
  PurchaseApprovalCorrectionScopeEnumSchema,
  PurchaseApprovalCorrectionStatusEnumSchema,
  PurchaseApprovalDecisionEnumSchema,
} from "../../enums.js";

export const RequestPurchaseOrderSubmitSchema = z.object({
  expected_version: z.number().int().positive(),
}).strict();
export type RequestPurchaseOrderSubmitDTO = z.input<typeof RequestPurchaseOrderSubmitSchema>;

export const RequestPurchaseOrderApproveSchema = z.object({
  expected_version: z.number().int().positive(),
}).strict();
export type RequestPurchaseOrderApproveDTO = z.input<typeof RequestPurchaseOrderApproveSchema>;

const PurchaseApprovalCorrectionInputSchema = z.object({
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  target_id: z.string().trim().min(1).max(255).optional(),
  field: z.string().trim().min(1).max(255).optional(),
  previous_value: z.unknown().nullable().optional(),
  suggested_value: z.unknown().nullable().optional(),
  reason: z.string().trim().min(1).max(500),
}).strict();

export const RequestPurchaseOrderCorrectionSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  corrections: z.array(PurchaseApprovalCorrectionInputSchema).max(100).optional(),
}).strict();
export type RequestPurchaseOrderCorrectionDTO = z.input<typeof RequestPurchaseOrderCorrectionSchema>;

export const ResponsePurchaseApprovalCorrectionSchema = z.object({
  id: z.string(),
  scope: PurchaseApprovalCorrectionScopeEnumSchema,
  target_id: z.string().nullable(),
  field: z.string().nullable(),
  previous_value: z.unknown().nullable(),
  suggested_value: z.unknown().nullable(),
  reason: z.string(),
  status: PurchaseApprovalCorrectionStatusEnumSchema,
  addressed_at: zDate.nullable(),
  created_at: zDate,
}).strict();
export type ResponsePurchaseApprovalCorrectionDTO = z.infer<typeof ResponsePurchaseApprovalCorrectionSchema>;

export const ResponsePurchaseApprovalSchema = z.object({
  id: z.string(),
  submission_no: z.number().int().positive(),
  po_version: z.number().int().positive(),
  submitted_by: z.string(),
  submitted_at: zDate,
  decision: PurchaseApprovalDecisionEnumSchema,
  decided_by: z.string().nullable(),
  decided_at: zDate.nullable(),
  reason: z.string().nullable(),
  created_at: zDate,
  corrections: z.array(ResponsePurchaseApprovalCorrectionSchema),
}).strict();
export type ResponsePurchaseApprovalDTO = z.infer<typeof ResponsePurchaseApprovalSchema>;
