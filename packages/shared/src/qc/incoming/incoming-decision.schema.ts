import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import { QCFullInspectionCheckEnumSchema, QCIssuePurposeEnumSchema, QCQualityCheckResultEnumSchema, type QCQualityCheckResultDTO } from "../../enums.js";
import {
  RMStockNonnegativeQuantitySchema,
  RMStockQuantitySchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCIdempotencyKeySchema, QCSamplingPlanKeySchema, QCVersionSchema, refuseNulCharacter } from "./incoming.schema.js";

// Quality check of one lot, and its final decision (docs/modules/qc/final-decision/api.md). The check is multipart: the part
// `payload` holds this JSON as text, and the part `photos` holds the new files. The server computes the source of each baris
// reject, n unit, Ac, Re, the recommendation, GOOD, REJECT, the BA number, and the held quantity. Every object is strict, so a
// body with one of those values answers 422 (AB1, AB6).

export const QC_DECISION_PAYLOAD_FIELD = "payload";
export const QC_DECISION_PHOTOS_FIELD = "photos";
export const QC_DECISION_MAX_PAYLOAD_BYTES = 256 * 1024;
export const QC_DECISION_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const QC_DECISION_MAX_TOTAL_PHOTO_BYTES = 100 * 1024 * 1024;
export const QC_DECISION_PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const QC_DECISION_MAX_DEFECTS = 50;
export const QC_DECISION_MAX_PHOTOS_PER_DEFECT = 5;
/**
 * New and earlier photos of one request together: the structural limit of the parse and of the checks before the replay lookup.
 * It stays at 30, so a request saved before final-decision BR53 still parses and replays (AB26).
 */
export const QC_DECISION_MAX_PHOTOS = 30;
/** Photos of one decision together (final-decision BR53). `qcDecisionPhotoRuleIssues` checks it after the replay lookup. */
export const QC_DECISION_PHOTO_LIMIT = 5;
export const QC_DECISION_MAX_SAMPLES = 10;

const DecisionReasonSchema = refuseNulCharacter(StockReasonSchema);

// A photo is a new file, by its position in the part `photos` from 1, or an earlier photo of a corrected decision of the
// lot (AB11). The service answers QC_DEFECT_PHOTO_INVALID for a photo that is named twice or not at all.
export const QCDefectPhotoInputSchema = z.union([
  z.strictObject({ file_position: z.number().int().min(1, "Foto tidak valid").max(QC_DECISION_MAX_PHOTOS, "Maksimal 30 foto") }),
  z.strictObject({ photo_slug: refuseNulCharacter(StockSlugSchema) }),
]);
export type QCDefectPhotoInputDTO = z.input<typeof QCDefectPhotoInputSchema>;

// Baris reject (final-decision BR10). The number is whole for a lot with a sampling plan; the server knows the plan.
export const QCDecisionDefectInputSchema = z.strictObject({
  defect_qty: RMStockQuantitySchema,
  reason: DecisionReasonSchema,
  photos: z.array(QCDefectPhotoInputSchema).max(QC_DECISION_MAX_PHOTOS_PER_DEFECT, "Maksimal 5 foto per baris").default([]),
});
export type QCDecisionDefectInputDTO = z.input<typeof QCDecisionDefectInputSchema>;

// Sample of the final decision (final-decision BR16): the peminta is the purpose of its Goods Issue. A sample for QC is SAMPLING.
export const QCDecisionSamplePurposeSchema = QCIssuePurposeEnumSchema.extract(["SAMPLING", "PRODEV", "OTHER"], { error: "Peminta harus QC, Prodev, atau Lainnya" });
export type QCDecisionSamplePurposeDTO = z.infer<typeof QCDecisionSamplePurposeSchema>;

export const QCDecisionSampleInputSchema = z.strictObject({
  purpose: QCDecisionSamplePurposeSchema,
  recipient_name: refuseNulCharacter(z.string().trim().min(1, "Penerima wajib diisi").max(255, "Penerima maksimal 255 karakter")),
  qty: RMStockQuantitySchema,
  purpose_detail: refuseNulCharacter(z.string().trim().min(1, "Keterangan wajib diisi").max(500, "Keterangan maksimal 500 karakter")),
});
export type QCDecisionSampleInputDTO = z.input<typeof QCDecisionSampleInputSchema>;

// ─── Special test (Uji Khusus) of one check (docs/modules/qc/special-test/api.md → Special test item) ───────────────
export const QC_DECISION_MAX_SPECIAL_TESTS = 3;
export const QC_SPECIAL_TEST_NAME_MAX = 100;

// BR3: the typed name, required and at most 100 characters after the trim. The database keeps it unique in its check without
// case and outer spaces (qc_decision_special_tests_name_key).
export const QCSpecialTestNameSchema = refuseNulCharacter(z.string({ error: "Nama uji wajib diisi" })
  .trim()
  .min(1, "Nama uji wajib diisi")
  .max(QC_SPECIAL_TEST_NAME_MAX, "Nama uji maksimal 100 karakter"));
export type QCSpecialTestNameDTO = z.infer<typeof QCSpecialTestNameSchema>;

// BR4: a special test counts defects only, as whole units. The bound of n unit needs the plan: the server checks it.
const SpecialTestTotalIssueSchema = z.number({ error: "Total issue wajib diisi" })
  .int("Total issue harus bilangan bulat")
  .min(0, "Total issue minimal 0");

// Baris issue of a special test: the visual line with a whole number above 0 (BR4).
export const QCSpecialTestDefectInputSchema = QCDecisionDefectInputSchema.extend({
  defect_qty: z.number({ error: "Jumlah wajib diisi" }).int("Jumlah harus bilangan bulat").positive("Jumlah harus lebih dari 0"),
});
export type QCSpecialTestDefectInputDTO = z.input<typeof QCSpecialTestDefectInputSchema>;

// One special test without the cross-field rules, so a form can extend it (FF02). The object is strict: the server takes the
// destroyed quantity from the stored plan (sample_size), so a quantity or a Goods Issue line answers 422 (AB1, S10).
export const QCSpecialTestFieldsSchema = z.strictObject({
  name: QCSpecialTestNameSchema,
  // "Uji merusak sampel" (BR11).
  destructive: z.boolean({ error: "Pilih apakah uji merusak sampel" }),
  // The special plan that the card showed (BR5). The server compares it with the current special plan.
  sampling_plan_key: QCSamplingPlanKeySchema,
  // Absent: the Default Uji Khusus. Present: a chosen PUBLISHED version with its reason (BR7).
  sampling_standard_slug: StockSlugSchema.optional(),
  sampling_reason: DecisionReasonSchema.optional(),
  total_issue_qty: SpecialTestTotalIssueSchema,
  defects: z.array(QCSpecialTestDefectInputSchema).max(QC_DECISION_MAX_DEFECTS, "Maksimal 50 baris").optional(),
});
export type QCSpecialTestFieldsDTO = z.input<typeof QCSpecialTestFieldsSchema>;

// The fields of one check without the cross-field rules, so a form can extend them.
export const QCDecisionItemFieldsSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  result: QCQualityCheckResultEnumSchema,
  // The sum of the baris reject (BR11). Absent only for REJECT_LOT.
  total_reject_qty: RMStockNonnegativeQuantitySchema.optional(),
  defects: z.array(QCDecisionDefectInputSchema).max(QC_DECISION_MAX_DEFECTS, "Maksimal 50 baris").optional(),
  // A choice against the sampling plan (BR12). The server knows when it is required.
  deviation_reason: DecisionReasonSchema.optional(),
  notes: refuseNulCharacter(StockNotesSchema).optional(),
  // The plan that QC saw, and a version other than the default with its reason (sampling-standard-simplify BR12–BR14).
  sampling_plan_key: QCSamplingPlanKeySchema.optional(),
  sampling_standard_slug: StockSlugSchema.optional(),
  sampling_reason: DecisionReasonSchema.optional(),
  // Additive (special-test BR2): absent means no special test; an empty array is refused.
  special_tests: z.array(QCSpecialTestFieldsSchema)
    .min(1, "Tambahkan minimal satu uji khusus")
    .max(QC_DECISION_MAX_SPECIAL_TESTS, "Paling banyak 3 uji khusus")
    .optional(),
  // "Sortir 100%" (full-inspection BR2): a HOLD that orders the sort of the rest.
  full_inspection: z.literal(true, { error: "Pilihan sortir 100% tidak valid" }).optional(),
  // "Jumlah diperiksa" (full-inspection BR6): present only on a sort result. The server compares it with the rest of the lot.
  checked_qty: RMStockQuantitySchema.optional(),
  // Why a new sample replaces an open HOLD (full-inspection BR16). The server knows when it is required.
  recheck_reason: DecisionReasonSchema.optional(),
});
export type QCDecisionItemFieldsDTO = z.input<typeof QCDecisionItemFieldsSchema>;

// Quantities have 2 decimals, so the sum in hundredths is exact (D07).
const toHundredths = (value: number): number => Math.round(value * 100);
const quantityText = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** "Jumlah baris 2 dari 3": null when the lines add up to Total Reject (BR11). The form shows the same text. */
export function defectSumMessage(totalRejectQty: number, quantities: readonly number[]): string | null {
  const sum = quantities.reduce((total, quantity) => total + toHundredths(quantity), 0);
  return sum === toHundredths(totalRejectQty) ? null : `Jumlah baris ${quantityText.format(sum / 100)} dari ${quantityText.format(totalRejectQty)}`;
}

type DecisionIssueTotals = {
  total_reject_qty?: number | undefined;
  special_tests?: ReadonlyArray<{ total_issue_qty: number }> | undefined;
};

/**
 * special-test BR24: the check has an issue when the visual Total Issue or the Total Issue of any special test is above 0. With an
 * issue the outcome choice (Cek ulang, Hold, Release) opens; without one the check is a Release. The form uses the same function.
 */
export function qcDecisionHasIssue({ total_reject_qty: total, special_tests: tests = [] }: DecisionIssueTotals): boolean {
  return (total ?? 0) > 0 || tests.some((test) => test.total_issue_qty > 0);
}

/** Rules that the entry alone can break. The rules that need the lot or its plan are in decision-calculation.ts. */
export function validateQCDecisionItem(value: z.output<typeof QCDecisionItemFieldsSchema>, ctx: z.RefinementCtx): void {
  const { total_reject_qty: total, defects = [], special_tests: specialTests = [] } = value;
  const addIssue = (path: (string | number)[], message: string): void => { ctx.addIssue({ code: "custom", path, message }); };

  if (value.result === "REJECT_LOT") {
    if (total !== undefined) addIssue(["total_reject_qty"], "Penolakan seluruh lot tidak punya total issue");
    if (defects.length > 0) addIssue(["defects"], "Penolakan seluruh lot tidak punya baris issue");
  } else if (total === undefined) {
    addIssue(["total_reject_qty"], "Total issue wajib diisi");
  } else {
    const message = defectSumMessage(total, defects.map((defect) => defect.defect_qty));
    if (message) addIssue(["defects"], message);
    if (!qcDecisionHasIssue(value) && value.result !== "RELEASED") addIssue(["result"], "Tanpa issue, lot hanya bisa di-release");
  }

  if (value.full_inspection && value.result !== "HOLD") addIssue(["full_inspection"], "Sortir 100% hanya untuk Hold");
  if (value.checked_qty !== undefined) {
    if (value.result !== "RELEASED") addIssue(["checked_qty"], "Jumlah diperiksa hanya untuk hasil sortir");
    else if (value.sampling_plan_key !== undefined || specialTests.length > 0) addIssue(["checked_qty"], "Hasil sortir tidak memakai sampel baru");
  }

  // special-test BR3, BR4, BR7, per test. The name is already trimmed; the database compares lower(btrim(name)).
  const names = new Set<string>();
  specialTests.forEach((test, index) => {
    const addTestIssue = (field: string, message: string): void => addIssue(["special_tests", index, field], message);
    const nameKey = test.name.toLowerCase();
    if (names.has(nameKey)) addTestIssue("name", "Nama uji sudah dipakai");
    names.add(nameKey);
    const sumMessage = defectSumMessage(test.total_issue_qty, (test.defects ?? []).map((defect) => defect.defect_qty));
    if (sumMessage) addTestIssue("defects", sumMessage);
    if (test.sampling_standard_slug !== undefined && test.sampling_reason === undefined) addTestIssue("sampling_reason", "Alasan wajib diisi");
    if (test.sampling_standard_slug === undefined && test.sampling_reason !== undefined) {
      addTestIssue("sampling_reason", "Alasan hanya untuk standar sampling selain default");
    }
  });

  if (value.sampling_standard_slug !== undefined && value.sampling_reason === undefined) addIssue(["sampling_reason"], "Alasan wajib diisi");
  if (value.sampling_standard_slug === undefined && value.sampling_reason !== undefined) {
    addIssue(["sampling_reason"], "Alasan hanya untuk standar sampling selain default");
  }
  if (value.sampling_standard_slug !== undefined && value.sampling_plan_key === undefined) {
    addIssue(["sampling_plan_key"], "Rencana sampling wajib dikirim bersama standar pilihan");
  }
}

export const QCDecisionItemInputSchema = QCDecisionItemFieldsSchema.superRefine(validateQCDecisionItem);

export type QCDecisionPhotoRuleCode = "QC_HOLD_PHOTO_REQUIRED" | "QC_DEFECT_PHOTO_LIMIT";
export type QCDecisionPhotoRuleIssue = { code: QCDecisionPhotoRuleCode; path: (string | number)[]; message: string };
type PhotoRuleItem = { result: QCQualityCheckResultDTO; defects?: ReadonlyArray<{ photos: readonly unknown[] }> | undefined };

/**
 * The photo rules of final-decision BR50 and BR53, with paths from the item. They are not in the parse schema: the service runs
 * them under the locks after the replay lookup, so a resend of an older request replays; the form runs them before the send.
 */
export function qcDecisionPhotoRuleIssues({ result, defects = [] }: PhotoRuleItem): QCDecisionPhotoRuleIssue[] {
  const total = defects.reduce((sum, defect) => sum + defect.photos.length, 0);
  if (total > QC_DECISION_PHOTO_LIMIT) {
    // special-test BR10, AC22: the cap is per test; the visual test and each special test have their own 5 photos.
    return [{ code: "QC_DEFECT_PHOTO_LIMIT", path: ["defects"], message: `Paling banyak ${QC_DECISION_PHOTO_LIMIT} foto per uji` }];
  }
  if (result !== "HOLD") return [];
  return defects.flatMap((defect, index): QCDecisionPhotoRuleIssue[] => defect.photos.length > 0
    ? []
    : [{ code: "QC_HOLD_PHOTO_REQUIRED", path: ["defects", index, "photos"], message: "Foto wajib untuk Hold" }]);
}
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

// GET /api/app/qc/incoming/:slug/decisions/:decisionSlug/defect-photos (final-decision BR52): every photo of one decision of the
// Incoming, in line and photo order. The BA print asks the decision whose lines it prints.
// Hono decodes the path, so an encoded NUL reaches the schema: refuse it here instead of a 500 at the read.
export const ParamQCDecisionPhotosSchema = z.strictObject({ slug: refuseNulCharacter(StockSlugSchema), decisionSlug: refuseNulCharacter(StockSlugSchema) });
export type ParamQCDecisionPhotosDTO = z.infer<typeof ParamQCDecisionPhotosSchema>;

export const ResponseQCDecisionPhotoLinksSchema = z.strictObject({
  photos: z.array(z.strictObject({ slug: z.string(), url: z.url(), expires_at: zDate })),
});
export type ResponseQCDecisionPhotoLinksDTO = z.infer<typeof ResponseQCDecisionPhotoLinksSchema>;

// POST /api/app/qc/incoming/:slug/final-decisions (final-decision BR15–BR19). It names the samples and the warehouse;
// the server computes GOOD, REJECT, and every total (S10). Without a warehouse, the goods go to the destination of the lot.
export const RequestQCIncomingFinalDecisionSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  samples: z.array(QCDecisionSampleInputSchema).max(QC_DECISION_MAX_SAMPLES, "Maksimal 10 pengambilan").optional(),
  destination_warehouse_slug: StockSlugSchema.optional(),
  notes: refuseNulCharacter(StockNotesSchema).optional(),
});
export type RequestQCIncomingFinalDecisionDTO = z.input<typeof RequestQCIncomingFinalDecisionSchema>;

// POST /api/app/qc/incoming/:slug/full-inspections (full-inspection BR13): Kepala QC moves an open HOLD to "Sortir 100%" or
// "Hitung 100%". The server knows when the reason is required (BR14).
export const RequestQCIncomingFullInspectionSchema = z.strictObject({
  expected_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  lot_slug: refuseNulCharacter(StockSlugSchema),
  expected_lot_version: QCVersionSchema,
  check: QCFullInspectionCheckEnumSchema,
  reason: DecisionReasonSchema.optional(),
});
export type RequestQCIncomingFullInspectionDTO = z.input<typeof RequestQCIncomingFullInspectionSchema>;
