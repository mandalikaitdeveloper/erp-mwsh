import type { z } from "zod";
import { RequestQCHoldActionSchema, type RequestQCHoldActionDTO } from "@erp/shared/qc/incoming/incoming-hold-action.schema";
import { QC_HOLD_ACTION_FIELDS, type QCHoldActionFieldDTO, type ResponseQCHoldActionDTO } from "@erp/shared/qc/incoming/incoming.schema";

// Form model of "Isi Berita Acara" (docs/modules/qc/form-templates/ui.md): the four texts of a HOLD, all optional (BR1, BR2).

export const HOLD_ACTION_LABEL: Record<QCHoldActionFieldDTO, string> = {
  root_cause: "Akar Permasalahan",
  corrective_action: "Tindakan Perbaikan",
  preventive_action: "Tindakan Pencegahan",
  conclusion: "Kesimpulan",
};

/** The hook adds the key and the lot version, so the form holds only the texts. The bound is the one of the server (BR11). */
export const HoldActionFormSchema = RequestQCHoldActionSchema.omit({ idempotency_key: true, expected_lot_version: true });
export type HoldActionFormValues = z.input<typeof HoldActionFormSchema>;
/** The texts of a request: the server replaces the four, so each key is always there. */
export type HoldActionTexts = Pick<RequestQCHoldActionDTO, QCHoldActionFieldDTO>;

export const NO_HOLD_ACTION: ResponseQCHoldActionDTO = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };

export const holdActionValues = (texts: HoldActionTexts): HoldActionFormValues => ({
  root_cause: texts.root_cause ?? "",
  corrective_action: texts.corrective_action ?? "",
  preventive_action: texts.preventive_action ?? "",
  conclusion: texts.conclusion ?? "",
});

const wireText = (text: string | null): string | null => text?.trim() || null;

export const toHoldActionTexts = (values: HoldActionFormValues): HoldActionTexts => ({
  root_cause: wireText(values.root_cause),
  corrective_action: wireText(values.corrective_action),
  preventive_action: wireText(values.preventive_action),
  conclusion: wireText(values.conclusion),
});

/** The server refuses a save without a change, so the dialog does not send it. */
export const isHoldActionUnchanged = (texts: HoldActionTexts, stored: ResponseQCHoldActionDTO): boolean =>
  QC_HOLD_ACTION_FIELDS.every((field) => texts[field] === stored[field]);
