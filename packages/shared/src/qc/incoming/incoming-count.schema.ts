import { z } from "zod";
import { RMStockNonnegativeQuantitySchema, RMStockQuantitySchema, StockReasonSchema, StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";
import { QCCountOutcomeEnumSchema } from "../../enums.js";
import { QC_COUNT_MAX_WEIGHTS } from "./count-calculation.js";
import { QC_COUNT_MAX_BOX_LINES, QC_COUNT_MAX_BOXES_PER_LINE, QCIdempotencyKeySchema, QCVersionSchema, refuseNulCharacter } from "./incoming.schema.js";

// Count of one lot from its boxes (docs/modules/qc/lot-inspection/api.md → Count request). The client sends what QC sees.
// The server computes the contents of the box sisa, the minimum, T, the quantity, the Selisih, and the note. Every object
// is strict, so a body with one of those values answers 422 (BR11, AB1).

export { QC_COUNT_MAX_BOX_LINES, QC_COUNT_MAX_BOXES_PER_LINE, QC_COUNT_MAX_WEIGHTS };
export const QC_COUNT_MAX_FINDINGS = 500;

const BoxCountSchema = z
  .number({ error: "Jumlah box wajib diisi" })
  .int("Jumlah box harus bilangan bulat")
  .max(QC_COUNT_MAX_BOXES_PER_LINE, "Maksimal 100.000 box per baris");
// The position of the baris isi in box_lines, from 1.
const LinePositionSchema = z.number().int().min(1, "Baris isi tidak valid").max(QC_COUNT_MAX_BOX_LINES, "Baris isi tidak valid");
const CountReasonSchema = refuseNulCharacter(StockReasonSchema);

// Baris isi (BR1). has_remainder_box says that the box sisa exists; the server computes its contents (BR5).
export const QCCountBoxLineInputSchema = z.strictObject({
  box_content_qty: RMStockQuantitySchema,
  box_count: BoxCountSchema.min(0, "Jumlah box minimal 0"),
  has_remainder_box: z.boolean(),
});
export type QCCountBoxLineInputDTO = z.input<typeof QCCountBoxLineInputSchema>;

// Baris temuan of a lot that is not weighed (BR3).
export const QCCountBoxFindingInputSchema = z.strictObject({
  line_position: LinePositionSchema,
  box_count: BoxCountSchema.min(1, "Jumlah box temuan minimal 1"),
  content_qty: RMStockNonnegativeQuantitySchema,
});
export type QCCountBoxFindingInputDTO = z.input<typeof QCCountBoxFindingInputSchema>;

// Net weight of one opened box of a KG lot (BR16). is_remainder_box marks the box sisa (README A11).
export const QCCountBoxWeightInputSchema = z.strictObject({
  line_position: LinePositionSchema,
  weight_qty: RMStockNonnegativeQuantitySchema,
  is_remainder_box: z.boolean(),
});
export type QCCountBoxWeightInputDTO = z.input<typeof QCCountBoxWeightInputSchema>;

// The fields of one count item without the cross-field rules, so a form can extend them.
export const QCCountItemFieldsSchema = z.strictObject({
  lot_slug: StockSlugSchema,
  expected_lot_version: QCVersionSchema,
  box_lines: z.array(QCCountBoxLineInputSchema).min(1, "Minimal 1 baris isi").max(QC_COUNT_MAX_BOX_LINES, "Maksimal 20 baris isi"),
  opened_box_count: z
    .number({ error: "Jumlah box dibuka wajib diisi" })
    .int("Jumlah box dibuka harus bilangan bulat")
    .min(0, "Jumlah box dibuka minimal 0"),
  findings: z.array(QCCountBoxFindingInputSchema).max(QC_COUNT_MAX_FINDINGS, "Maksimal 500 temuan").optional(),
  weights: z.array(QCCountBoxWeightInputSchema).max(QC_COUNT_MAX_WEIGHTS, "Maksimal 500 berat bersih").optional(),
  // A surplus above the PO remainder needs it (BR24).
  over_receipt_reason: CountReasonSchema.optional(),
  // The user accepted a quantity above 110% of Jumlah diterima (BR25).
  confirm_over_tolerance: z.boolean().optional(),
  // What QC chose for a count with a difference (final-decision BR4). The server knows the difference.
  outcome: QCCountOutcomeEnumSchema.optional(),
  // Why a held lot is released with the quantity of its HOLD (final-decision BR35).
  release_reason: CountReasonSchema.optional(),
  // "Hitung 100%" (full-inspection BR2): a HOLD that orders a full count.
  full_inspection: z.literal(true, { error: "Pilihan hitung 100% tidak valid" }).optional(),
  // The full count, or its correction (full-inspection BR8, BR12).
  full_count: z.literal(true, { error: "Hitung 100% tidak valid" }).optional(),
});
export type QCCountItemFieldsDTO = z.input<typeof QCCountItemFieldsSchema>;

/** Rules that the entry alone can break (BR3, BR5, BR8). The rules that need the lot are in count-calculation.ts. */
export function validateQCCountBoxes(value: z.output<typeof QCCountItemFieldsSchema>, ctx: z.RefinementCtx): void {
  const { box_lines: lines, findings = [], weights = [], opened_box_count: opened } = value;
  const addIssue = (path: (string | number)[], message: string): void => { ctx.addIssue({ code: "custom", path, message }); };
  const total = lines.reduce((sum, line) => sum + line.box_count, 0);
  if (value.full_inspection && value.outcome !== "HOLD") addIssue(["full_inspection"], "Hitung 100% hanya untuk Hold");
  if (value.full_count && value.outcome !== undefined && value.outcome !== "RELEASED") addIssue(["full_count"], "Hasil hitung 100% hanya untuk Release");
  if (opened > total) addIssue(["opened_box_count"], `Paling banyak ${total} box`);

  lines.forEach((line, index) => {
    if (!line.has_remainder_box) return;
    if (lines.length > 1) addIssue(["box_lines", index, "has_remainder_box"], "Box sisa hanya untuk satu baris isi");
    if (line.box_count === 0) addIssue(["box_lines", index, "has_remainder_box"], "Box sisa butuh minimal 1 box");
  });

  const usedBoxes = lines.map((line) => (line.has_remainder_box ? 1 : 0));
  findings.forEach((finding, index) => {
    const line = lines[finding.line_position - 1];
    if (!line) return addIssue(["findings", index, "line_position"], "Baris isi tidak ditemukan");
    if (finding.content_qty === line.box_content_qty) addIssue(["findings", index, "content_qty"], "Isi sebenarnya harus berbeda dari isi per box");
    usedBoxes[finding.line_position - 1]! += finding.box_count;
    if (usedBoxes[finding.line_position - 1]! > line.box_count) addIssue(["findings", index, "box_count"], "Jumlah box temuan melebihi box fisik");
  });
  if (findings.reduce((sum, finding) => sum + finding.box_count, 0) > opened) {
    addIssue(["opened_box_count"], "Jumlah box temuan melebihi box yang dibuka");
  }

  const weighedRemainders = new Set<number>();
  weights.forEach((weight, index) => {
    const line = lines[weight.line_position - 1];
    if (!line) return addIssue(["weights", index, "line_position"], "Baris isi tidak ditemukan");
    if (!weight.is_remainder_box) {
      usedBoxes[weight.line_position - 1]! += 1;
      if (usedBoxes[weight.line_position - 1]! > line.box_count) addIssue(["weights", index, "weight_qty"], "Jumlah berat bersih melebihi box fisik");
      return;
    }
    if (!line.has_remainder_box) addIssue(["weights", index, "is_remainder_box"], "Baris isi ini tidak punya box sisa");
    if (weighedRemainders.has(weight.line_position)) addIssue(["weights", index, "is_remainder_box"], "Box sisa hanya satu per baris isi");
    weighedRemainders.add(weight.line_position);
  });
}

export const QCCountItemInputSchema = QCCountItemFieldsSchema.superRefine(validateQCCountBoxes);
export type QCCountItemInputDTO = z.input<typeof QCCountItemInputSchema>;

// The form saves one lot per view, and one save sends one notification (DEC22, BR34).
const OneCountItemSchema = z.array(QCCountItemInputSchema).length(1, "Hitung tepat satu lot per simpan");

// POST /api/app/qc/incoming/:slug/counts
export const RequestQCIncomingCountSchema = z.strictObject({
  expected_version: QCVersionSchema,
  expected_po_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  count_items: OneCountItemSchema,
});
export type RequestQCIncomingCountDTO = z.input<typeof RequestQCIncomingCountSchema>;

// POST /api/app/qc/incoming/:slug/corrections with the kind COUNT (BR14). Without count_items it only reverses the count,
// as before (count-decision-ux, H06). The web app always sends the new count.
export const RequestQCIncomingCountCorrectionSchema = z.strictObject({
  expected_version: QCVersionSchema,
  expected_po_version: QCVersionSchema,
  idempotency_key: QCIdempotencyKeySchema,
  correction_kind: z.literal("COUNT"),
  source_event_slug: StockSlugSchema,
  reason: CountReasonSchema,
  count_items: OneCountItemSchema.optional(),
});
export type RequestQCIncomingCountCorrectionDTO = z.input<typeof RequestQCIncomingCountCorrectionSchema>;
