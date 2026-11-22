import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { StockReasonSchema } from "../../../inventory/stock-condition/stock-condition.schema.js";

// Approval switches of the warehouse transfer (BR21). Both are on at the first deploy.
// A change needs `system:settings:manage`, a reason, and the revision that the admin saw.
export const RequestStockTransferPolicySchema = z.strictObject({
  send_approval_enabled: z.boolean({ error: "Saklar approval kirim wajib diisi" }),
  receive_approval_enabled: z.boolean({ error: "Saklar approval penerimaan wajib diisi" }),
  reason: StockReasonSchema,
  expected_revision: z.number().int("Revisi harus bilangan bulat").positive("Revisi harus > 0"),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
});
export type RequestStockTransferPolicyDTO = z.input<typeof RequestStockTransferPolicySchema>;

// One row per committed revision, with the values before and after and the actor.
const StockTransferPolicyHistorySchema = z.object({
  revision: z.number().int().positive(),
  before_send_enabled: z.boolean(),
  after_send_enabled: z.boolean(),
  before_receive_enabled: z.boolean(),
  after_receive_enabled: z.boolean(),
  reason: z.string(),
  actor: z.object({ id: z.string(), email: z.string() }),
  created_at: zDate,
});

export const ResponseStockTransferPolicySchema = z.object({
  send_approval_enabled: z.boolean(),
  receive_approval_enabled: z.boolean(),
  revision: z.number().int().positive(),
  updated_at: zDate,
  history: z.array(StockTransferPolicyHistorySchema),
  // PUT only: true when an idempotent replay returns the first result.
  replayed: z.boolean().optional(),
});
export type ResponseStockTransferPolicyDTO = z.infer<typeof ResponseStockTransferPolicySchema>;
