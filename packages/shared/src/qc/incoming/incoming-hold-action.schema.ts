import { z } from "zod";
import { StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCVersionSchema, refuseNulCharacter } from "./incoming.schema.js";

// The four Berita Acara texts of a HOLD (docs/modules/qc/form-templates/api.md → Change request). The current texts and their
// history are response fields of the Incoming: incoming.schema.ts.

export const QC_HOLD_ACTION_TEXT_MAX_LENGTH = 2000;

// Optional for the user, required as a key: a missing key answers 422, so it never clears a text (BR2). The trim runs before the
// bound (BR11) and a blank text becomes null. It removes the whitespace set of the CHECKs of qc_hold_actions (data.md I3).
const HoldActionTextSchema = refuseNulCharacter(z.string().trim().max(QC_HOLD_ACTION_TEXT_MAX_LENGTH, "Maksimal 2.000 karakter"))
  .nullable()
  .transform((text) => text || null);

// PATCH /api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action and .../counts/:countSlug/hold-action. It replaces the four
// texts. The object is strict: the server sets the revision, the account, and the time (S10).
export const RequestQCHoldActionSchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
  expected_lot_version: QCVersionSchema,
  root_cause: HoldActionTextSchema,
  corrective_action: HoldActionTextSchema,
  preventive_action: HoldActionTextSchema,
  conclusion: HoldActionTextSchema,
});
export type RequestQCHoldActionDTO = z.input<typeof RequestQCHoldActionSchema>;

const PathSlugSchema = refuseNulCharacter(StockSlugSchema);

export const ParamQCDecisionHoldActionSchema = z.strictObject({ slug: PathSlugSchema, decisionSlug: PathSlugSchema });
export type ParamQCDecisionHoldActionDTO = z.infer<typeof ParamQCDecisionHoldActionSchema>;

export const ParamQCCountHoldActionSchema = z.strictObject({ slug: PathSlugSchema, countSlug: PathSlugSchema });
export type ParamQCCountHoldActionDTO = z.infer<typeof ParamQCCountHoldActionSchema>;
