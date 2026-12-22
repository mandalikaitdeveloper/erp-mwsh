import { z } from "zod";
import { StockSlugSchema } from "../../warehouse/stock/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCVersionSchema, refuseNulCharacter } from "./incoming.schema.js";

// The three texts of part IV of the Berita Acara (docs/modules/qc/form-templates/api.md): Akar Permasalahan, Tindakan Perbaikan, and
// Tindakan Pencegahan of one Hold. Every object is strict: the server sets the revision, the account, and the time (S10).

export const QC_HOLD_ACTION_TEXT_MAX = 2_000;

// BR20: at most 2.000 characters after the trim. A blank text becomes null, so the CHECKs of qc_hold_actions never meet one.
const HoldActionTextSchema = refuseNulCharacter(
  z.string({ error: "Teks tidak valid" }).trim().max(QC_HOLD_ACTION_TEXT_MAX, "Maksimal 2.000 karakter"),
).nullable().transform((text) => text || null);

// `hold_action` of a check with the outcome HOLD: every text is optional (BR2). Three empty texts equal no `hold_action`.
export const QCHoldActionInputSchema = z.strictObject({
  root_cause: HoldActionTextSchema.optional(),
  corrective_action: HoldActionTextSchema.optional(),
  preventive_action: HoldActionTextSchema.optional(),
});
export type QCHoldActionInputDTO = z.input<typeof QCHoldActionInputSchema>;

/** The cross-field message of a check: only a Hold has the three texts. */
export const QC_HOLD_ACTION_ONLY_HOLD_MESSAGE = "Tindakan koreksi dan pencegahan hanya untuk Hold";

// PATCH /api/app/qc/incoming/:slug/decisions/:decisionSlug/hold-action and /counts/:countSlug/hold-action. It replaces the three
// texts, so each key is required: a missing key answers 422 and never clears a text.
export const RequestQCIncomingHoldActionSchema = z.strictObject({
  idempotency_key: QCIdempotencyKeySchema,
  expected_lot_version: QCVersionSchema,
  root_cause: HoldActionTextSchema,
  corrective_action: HoldActionTextSchema,
  preventive_action: HoldActionTextSchema,
});
export type RequestQCIncomingHoldActionDTO = z.input<typeof RequestQCIncomingHoldActionSchema>;

export const ParamQCDecisionHoldActionSchema = z.strictObject({ slug: refuseNulCharacter(StockSlugSchema), decisionSlug: refuseNulCharacter(StockSlugSchema) });
export type ParamQCDecisionHoldActionDTO = z.infer<typeof ParamQCDecisionHoldActionSchema>;
export const ParamQCCountHoldActionSchema = z.strictObject({ slug: refuseNulCharacter(StockSlugSchema), countSlug: refuseNulCharacter(StockSlugSchema) });
export type ParamQCCountHoldActionDTO = z.infer<typeof ParamQCCountHoldActionSchema>;
