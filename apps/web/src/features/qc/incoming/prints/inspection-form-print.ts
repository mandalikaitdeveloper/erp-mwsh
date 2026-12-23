import type { QCInspectionQuantityResultDTO, QCInspectionStatusDTO, ResponseQCInspectionFormDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { formatBusinessDate, qty } from "@/features/qc/qc-format";
import { lotSourceFieldsWithoutItem, signatureBox, type LotPrint } from "./lot-document";

/** `form`: the `inspection_form` of the lot. The server computes it, and this print only formats it (FA10). */
export type InspectionFormPrint = LotPrint & { form: ResponseQCInspectionFormDTO };

type PlannedTest = Extract<NonNullable<ResponseQCInspectionFormDTO["visual_test"]>, { sample_size: number }>;

const NOT_CHECKED = "Belum diperiksa";
const QUANTITY_RESULT: Record<QCInspectionQuantityResultDTO, string> = { MATCH: "Sesuai", SHORT: "Kurang", OVER: "Lebih" };
const TEST_RESULT: Record<PlannedTest["result"], string> = { PASSED: "Lolos", ABOVE_LIMIT: "Melebihi batas" };
const STATUS: Record<QCInspectionStatusDTO, string> = {
  ISSUE: "ISSUE", PARTIAL_RELEASE: "RELEASE SEBAGIAN", RELEASE: "RELEASE", HOLD: "HOLD", WAITING_FINAL_DECISION: "MENUNGGU KEPUTUSAN RILIS", INCOMPLETE: "BELUM SELESAI",
};

/** The lines of one cell: the column keeps its line breaks. */
const cell = (lines: readonly string[]): string => lines.join("\n");

function quantityLines({ quantity }: ResponseQCInspectionFormDTO, uom: string | null): string[] {
  if (!quantity) return [NOT_CHECKED];
  const result = QUANTITY_RESULT[quantity.result];
  return [quantity.result === "MATCH" ? result : `${result} ${qty(quantity.difference_qty, uom)}`, ...(quantity.is_hold ? ["HOLD"] : [])];
}

const plannedNumbers = ({ defect_qty, sample_size, ac, re }: PlannedTest): string =>
  `Cacat ${formatQuantity(defect_qty)}, n ${formatQuantity(sample_size)}, Ac ${formatQuantity(ac)} / Re ${formatQuantity(re)}`;

function visualLines({ visual_test: test }: ResponseQCInspectionFormDTO, uom: string | null): string[] {
  if (!test) return [NOT_CHECKED];
  if (test.result !== "CHECKED") return [TEST_RESULT[test.result], plannedNumbers(test)];
  // BR17: a check without a plan counts in the unit of the lot. A lot from before the stored sample has no number.
  return ["Diperiksa", ...(test.defect_qty === null ? [] : [`Cacat ${qty(test.defect_qty, uom)}`])];
}

function specialLines({ special_tests: tests }: ResponseQCInspectionFormDTO): string[] {
  if (!tests) return [NOT_CHECKED];
  return tests.length === 0 ? ["-"] : tests.flatMap((test) => [`${test.name}: ${TEST_RESULT[test.result]}`, plannedNumbers(test)]);
}

/** BR20: Good and Issue print only for a partial release and an issue. They are null for a released count of 0. */
function statusLines({ status, good_qty, issue_qty }: ResponseQCInspectionFormDTO, uom: string | null): string[] {
  const shown = status === "PARTIAL_RELEASE" || status === "ISSUE";
  return [
    STATUS[status],
    ...(shown && good_qty !== null ? [`Good ${qty(good_qty, uom)}`] : []),
    ...(shown && issue_qty !== null ? [`Issue ${qty(issue_qty, uom)}`] : []),
  ];
}

/** BR22: one line per entry; without an entry, two ruled lines to fill in by hand. */
function remarkLines({ ba_numbers, release_reasons, notes }: ResponseQCInspectionFormDTO): Array<{ text: string | null }> {
  const entries = [...ba_numbers.map((number) => `BA: ${number}`), ...release_reasons.map((reason) => `Alasan release: ${reason}`), ...notes.map((note) => `Catatan: ${note}`)];
  return entries.length > 0 ? entries.map((text) => ({ text })) : [{ text: null }, { text: null }];
}

/** "Pemeriksaan Barang Datang": the checks of one lot in the layout of form FRM-QC-02 (form-templates BR12, ui.md → Prints). */
export function buildInspectionFormDocument({ form, ...source }: InspectionFormPrint): PrintDocumentOptions {
  const { incoming, item, lot } = source;
  return {
    title: "Pemeriksaan Barang Datang",
    orientation: "portrait",
    documentNumber: lot.lot_code,
    status: STATUS[form.status],
    fields: [
      { label: "Tanggal Kedatangan", value: formatBusinessDate(incoming.received_on) },
      { label: "Tanggal Pemeriksaan", value: formatBusinessDate(form.inspected_on) },
      ...lotSourceFieldsWithoutItem(source),
      { label: "Jumlah Barang", value: `${qty(lot.received_qty, item.unit.name)}${form.box_count === null ? "" : ` (${formatQuantity(form.box_count)} box)`}` },
      { label: "Box dibuka", value: form.opened_box_count === null ? null : formatQuantity(form.opened_box_count) },
    ],
    columns: [
      { key: "code", label: "Kode Barang" }, { key: "name", label: "Nama Barang" }, { key: "quantity", label: "Jumlah", keepSpaces: true },
      { key: "special", label: "Uji Khusus", keepSpaces: true }, { key: "visual", label: "Uji Fisik/Visual", keepSpaces: true }, { key: "status", label: "Status", keepSpaces: true },
    ],
    rows: [{
      code: item.item.sku, name: item.item.name, quantity: cell(quantityLines(form, item.unit.name)), special: cell(specialLines(form)),
      visual: cell(visualLines(form, item.unit.name)), status: cell(statusLines(form, item.unit.name)),
    }],
    blocks: [{ title: "Catatan", lines: remarkLines(form), longText: true }],
    signatures: ["Dibuat oleh", "Disetujui oleh", "Diverifikasi oleh"].map((title) => signatureBox(title, "")),
  };
}

export const renderInspectionFormPrint = (data: InspectionFormPrint): string => renderDocumentPrintHtml(buildInspectionFormDocument(data));
