import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import { QCDecisionResultEnumSchema, QCDefectSourceEnumSchema, QCIssuePurposeEnumSchema } from "../../enums.js";
import {
  RMStockNonnegativeQuantitySchema,
  RMStockQuantitySchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCSamplingPlanKeySchema, QCVersionSchema, refuseNulCharacter } from "./incoming.schema.js";

// Quality decision of one lot (docs/modules/qc/lot-inspection/api.md → Decision request). The request is multipart: the part
// `payload` holds this JSON as text, and the part `photos` holds the new files. The server computes Jumlah cacat, n unit,
// Ac, Re, the recommendation, the BA number, and the held quantity. Every object is strict, so a body with one of those
// values answers 422 (AB5).

export const QC_DECISION_PAYLOAD_FIELD = "payload";
export const QC_DECISION_PHOTOS_FIELD = "photos";
export const QC_DECISION_MAX_PAYLOAD_BYTES = 256 * 1024;
export const QC_DECISION_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const QC_DECISION_MAX_TOTAL_PHOTO_BYTES = 100 * 1024 * 1024;
export const QC_DECISION_PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const QC_DECISION_MAX_DEFECTS = 50;
export const QC_DECISION_MAX_PHOTOS_PER_DEFECT = 5;
/** New and earlier photos of one decision together. */
export const QC_DECISION_MAX_PHOTOS = 30;
export const QC_DECISION_MAX_SAMPLES = 10;

const DecisionReasonSchema = refuseNulCharacter(StockReasonSchema);

// A photo is a new file, by its position in the part `photos` from 1, or an earlier photo of a corrected decision of the
// lot (AB11). The service answers QC_DEFECT_PHOTO_INVALID for a photo that is named twice or not at all.
export const QCDefectPhotoInputSchema = z.union([
  z.strictObject({ file_position: z.number().int().min(1, "Foto tidak valid").max(QC_DECISION_MAX_PHOTOS, "Maksimal 30 foto") }),
  z.strictObject({ photo_slug: StockSlugSchema }),
]);
export type QCDefectPhotoInputDTO = z.input<typeof QCDefectPhotoInputSchema>;

// Baris cacat (BR45). The number is whole for a lot with a sampling plan; the server knows the plan.
export const QCDecisionDefectInputSchema = z.strictObject({
  source: QCDefectSourceEnumSchema,
  defect_qty: RMStockQuantitySchema,
  reason: DecisionReasonSchema,
  photos: z.array(QCDefectPhotoInputSchema).min(1, "Minimal 1 foto").max(QC_DECISION_MAX_PHOTOS_PER_DEFECT, "Maksimal 5 foto per cacat"),
});
export type QCDecisionDefectInputDTO = z.input<typeof QCDecisionDefectInputSchema>;

// Permintaan Sampel (BR54): the peminta is the purpose of its Goods Issue. A sample for QC is SAMPLING.
export const QCDecisionSamplePurposeSchema = QCIssuePurposeEnumSchema.extract(["SAMPLING", "PRODEV"], { error: "Peminta harus QC atau Prodev" });
export type QCDecisionSamplePurposeDTO = z.infer<typeof QCDecisionSamplePurposeSchema>;

export const QCDecisionSampleInputSchema = z.strictObject({
  purpose: QCDecisionSamplePurposeSchema,
  recipient_name: refuseNulCharacter(z.string().trim().min(1, "Penerima wajib diisi").max(255, "Penerima maksimal 255 karakter")),
  qty: RMStockQuantitySchema,
  purpose_detail: refuseNulCharacter(z.string().trim().min(1, "Keperluan wajib diisi").max(500, "Keperluan maksimal 500 karakter")),
});
export type QCDecisionSampleInputDTO = z.input<typeof QCDecisionSampleInputSchema>;

// The fields of one decision without the cross-field rules, so a form can extend them.
export const QCDecisionItemFieldsSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  result: QCDecisionResultEnumSchema,
  // Required for DECIDED, absent for HOLD.
  good_qty: RMStockNonnegativeQuantitySchema.optional(),
  reject_qty: RMStockNonnegativeQuantitySchema.optional(),
  // The tick "Tidak ada cacat" (BR36). A later decision of the lot sends no tick and no cacat sampel (BR44).
  no_defects: z.boolean().optional(),
  defects: z.array(QCDecisionDefectInputSchema).max(QC_DECISION_MAX_DEFECTS, "Maksimal 50 baris cacat").optional(),
  // Against the recommendation (BR40), or a HOLD without it (BR49). The server knows when it is required.
  deviation_reason: DecisionReasonSchema.optional(),
  notes: refuseNulCharacter(StockNotesSchema).optional(),
  samples: z.array(QCDecisionSampleInputSchema).max(QC_DECISION_MAX_SAMPLES, "Maksimal 10 permintaan sampel").optional(),
  // The plan that QC saw, and a version other than the default with its reason (sampling-standard-simplify BR12–BR14).
  sampling_plan_key: QCSamplingPlanKeySchema.optional(),
  sampling_standard_slug: StockSlugSchema.optional(),
  sampling_reason: DecisionReasonSchema.optional(),
});
export type QCDecisionItemFieldsDTO = z.input<typeof QCDecisionItemFieldsSchema>;

// Quantities have 2 decimals, so the sum in hundredths is exact (D07).
const toHundredths = (value: number): number => Math.round(value * 100);

/** Rules that the entry alone can break. The rules that need the lot or its plan are in decision-calculation.ts. */
export function validateQCDecisionItem(value: z.output<typeof QCDecisionItemFieldsSchema>, ctx: z.RefinementCtx): void {
  const { good_qty: good, reject_qty: reject, samples = [], defects = [] } = value;
  const addIssue = (path: (string | number)[], message: string): void => { ctx.addIssue({ code: "custom", path, message }); };

  if (value.result === "HOLD") {
    if (good !== undefined) addIssue(["good_qty"], "Lot HOLD tidak punya jumlah GOOD");
    if (reject !== undefined) addIssue(["reject_qty"], "Lot HOLD tidak punya jumlah REJECT");
    if (samples.length > 0) addIssue(["samples"], "Lot HOLD tidak punya permintaan sampel");
  } else {
    if (good === undefined) addIssue(["good_qty"], "Jumlah GOOD wajib diisi");
    if (reject === undefined) addIssue(["reject_qty"], "Jumlah REJECT wajib diisi");
    if (good !== undefined && reject !== undefined && good + reject <= 0) addIssue(["good_qty"], "Jumlah GOOD dan REJECT harus lebih dari 0");
    if (good !== undefined && samples.reduce((sum, sample) => sum + toHundredths(sample.qty), 0) > toHundredths(good)) {
      addIssue(["samples"], "Jumlah sampel melebihi GOOD");
    }
  }

  if (value.no_defects === true && defects.length > 0) addIssue(["no_defects"], "Pilih tidak ada cacat atau isi baris cacat");

  if (value.sampling_standard_slug !== undefined && value.sampling_reason === undefined) addIssue(["sampling_reason"], "Alasan wajib diisi");
  if (value.sampling_standard_slug === undefined && value.sampling_reason !== undefined) {
    addIssue(["sampling_reason"], "Alasan hanya untuk standar sampling selain default");
  }
  if (value.sampling_standard_slug !== undefined && value.sampling_plan_key === undefined) {
    addIssue(["sampling_plan_key"], "Rencana sampling wajib dikirim bersama standar pilihan");
  }
}

export const QCDecisionItemInputSchema = QCDecisionItemFieldsSchema.superRefine(validateQCDecisionItem);
export type QCDecisionItemInputDTO = z.input<typeof QCDecisionItemInputSchema>;

// The part `payload` of POST /api/app/qc/incoming/:slug/decisions. One save decides one lot.
export const RequestQCIncomingDecisionSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  decision_items: z.array(QCDecisionItemInputSchema).length(1, "Putuskan tepat satu lot per simpan"),
});
export type RequestQCIncomingDecisionDTO = z.input<typeof RequestQCIncomingDecisionSchema>;

// GET /api/app/qc/incoming/:slug/defect-photos/:photoSlug and
// GET /api/app/purchase/po/:slug/reject-followups/photos/:photoSlug. slug is the Incoming or the PO of the path.
export const ParamQCDefectPhotoSchema = z.strictObject({ slug: StockSlugSchema, photoSlug: StockSlugSchema });
export type ParamQCDefectPhotoDTO = z.infer<typeof ParamQCDefectPhotoSchema>;

export const ResponseQCDefectPhotoLinkSchema = z.strictObject({ url: z.url(), expires_at: zDate });
export type ResponseQCDefectPhotoLinkDTO = z.infer<typeof ResponseQCDefectPhotoLinkSchema>;
