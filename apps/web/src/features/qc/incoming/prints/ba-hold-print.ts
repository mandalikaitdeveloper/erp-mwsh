import { renderDocumentPrintHtml, type PrintDocumentOptions, type PrintDocumentSection } from "@/lib/utils/print-report";
import { formatQuantity } from "@/lib/utils";
import { qty } from "../../qc-format";
import { round2 } from "../../qc-form";
import { holdSample, type IncomingLot } from "../incoming-decision-forms";
import { checkAction } from "../full-inspection-text";
import { samplingVersionName } from "../incoming-decision-plans";
import { BA_FINDINGS_TITLE, BA_PHOTOS_TITLE, baForm, defectTotal, lotSourceFieldsWithoutItem, planFields, type LotPrint } from "./lot-document";

type Hold = IncomingLot["decisions"][number];
type Defect = Hold["defects"][number];
type SpecialTest = NonNullable<Hold["special_tests"]>[number];

/** The short-lived address of each photo, by photo slug. The caller reads them just before the print. */
export type BaPhotoLinks = ReadonlyMap<string, string>;

export type BaHoldPrint = LotPrint & { hold: Hold; photoLinks?: BaPhotoLinks };

const firstDecision = ({ hold, lot }: Pick<BaHoldPrint, "hold" | "lot">) => lot.decisions.find((decision) => decision.slug === hold.sample_decision_slug);

/** The decision whose lines the BA shows: the HOLD, or the first decision for a held rest (BR57). */
function shownDecision(data: Pick<BaHoldPrint, "hold" | "lot">): Hold {
  const first = firstDecision(data);
  return first && !data.hold.defects.some((defect) => defect.source === "SAMPLE") ? first : data.hold;
}

/** The decision whose lines the BA shows, so its photos are the printed ones (final-decision BR52, lot-inspection BR44). */
export const baHoldPhotoDecisionSlug = (data: Pick<BaHoldPrint, "hold" | "lot">): string => shownDecision(data).slug;

const VISUAL_TEST = "Uji Visual";
type TestPart = { name: string; lines: Defect[]; test?: SpecialTest };

/**
 * The tests of the BA in print order (special-test BR18): the visual test, then each special test with its own lines. The baris cacat
 * are the sample of the HOLD, or of the first decision for a held rest (BR57).
 */
function testParts(data: Pick<BaHoldPrint, "hold" | "lot">) {
  const { plan, defectQty, defects } = holdSample(data.hold, firstDecision(data));
  const tests = shownDecision(data).special_tests ?? [];
  const parts: TestPart[] = [
    { name: VISUAL_TEST, lines: defects.filter((defect) => (defect.special_test_position ?? null) === null) },
    ...tests.map((test) => ({ name: test.name, test, lines: defects.filter((defect) => defect.special_test_position === test.position) })),
  ];
  return { plan, defectQty, tests, parts };
}

const byPosition = <T extends { position: number }>(items: readonly T[]): T[] => [...items].sort((a, b) => a.position - b.position);

/** The photos that the BA prints, in print order. */
export const baHoldPhotoSlugs = (data: Pick<BaHoldPrint, "hold" | "lot">): string[] =>
  testParts(data).parts.flatMap(({ lines }) => lines.flatMap((defect) => byPosition(defect.photos).map((photo) => photo.slug)));

/** special-test BR18, BR22: the units that the destructive tests of the HOLD destroyed, and that its Goods Issues still hold. */
const destroyedQty = (tests: readonly SpecialTest[]): number =>
  round2(tests.reduce((sum, { destructive, issue }) => sum + (destructive && issue && issue.status !== "REVERSED" ? issue.qty : 0), 0));

const FINDING_COLUMNS: PrintDocumentSection["columns"] = [
  { key: "no", label: "No" }, { key: "reason", label: "Temuan" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" },
];

/** "Uji Khusus — <nama uji>" with the version, n unit, Ac / Re, and Jumlah cacat above its lines (special-test ui.md → BA print). */
function specialTitle({ name, sampling_plan: plan, defect_qty }: SpecialTest): string {
  return `Uji Khusus — ${name} · ${samplingVersionName(plan.standard)} · Unit diperiksa ${formatQuantity(plan.sample_size)} · Ac ${formatQuantity(plan.ac)} / Re ${formatQuantity(plan.re)} · Jumlah cacat ${formatQuantity(defect_qty)}`;
}

/**
 * The Berita Acara of one HOLD in the layout of form FRM-QC-11 (BR51). It keeps the quantity that the HOLD stored, also after a
 * correction or a new count (BR57). The ERP fields that the form has not got stay in the identity block (user decision 2026-12-19).
 * With special tests, II. Hasil Temuan has one table per test and the photos name their test (special-test BR18).
 */
export function buildBaHoldDocument({ hold, photoLinks = new Map(), ...source }: BaHoldPrint): PrintDocumentOptions {
  const { plan, defectQty, tests, parts } = testParts({ hold, lot: source.lot });
  const { uom } = source.item.rm;
  const form = baForm({ item: source.item, occurredOn: hold.occurred_on, heldQty: qty(hold.held_qty ?? 0, uom), note: hold.notes, action: checkAction(hold.full_inspection, "QUALITY") });
  const destroyed = destroyedQty(tests);
  const tableOf = ({ lines, test }: TestPart): PrintDocumentSection["rows"] => (lines.length > 0
    ? lines.map((defect, index) => ({ no: index + 1, reason: defect.reason, defect_qty: qty(defect.defect_qty, plan || test ? null : uom), photos: defect.photos.length }))
    : [{ reason: "Tidak ada cacat" }]);
  let photoNumber = 0;
  return {
    ...form,
    rows: destroyed > 0 ? [...form.rows, { no: "", name: "Unit rusak karena uji", code: "", qty: qty(destroyed, uom) }] : form.rows,
    documentNumber: hold.ba_number ?? "—",
    status: "HOLD",
    watermark: hold.reversed ? "DIBATALKAN" : null,
    fields: [
      ...lotSourceFieldsWithoutItem(source),
      ...planFields(plan),
      { label: "Jumlah cacat", value: defectTotal(defectQty, plan, uom) },
      { label: "Alasan menahan", value: hold.deviation_reason },
    ],
    sections: tests.length === 0
      ? [{ title: BA_FINDINGS_TITLE, columns: FINDING_COLUMNS, rows: tableOf(parts[0]!) }]
      : parts.map((part) => ({ title: part.test ? specialTitle(part.test) : `${BA_FINDINGS_TITLE} — ${VISUAL_TEST}`, columns: FINDING_COLUMNS, rows: tableOf(part) })),
    photos: {
      title: BA_PHOTOS_TITLE,
      items: parts.flatMap(({ name, lines }) => lines.flatMap((defect) => byPosition(defect.photos).map((photo) => ({
        src: photoLinks.get(photo.slug) ?? "",
        caption: tests.length === 0 ? `Foto ${++photoNumber}. ${defect.reason}` : `Foto ${++photoNumber}. ${name}: ${defect.reason}`,
      })))),
    },
  };
}

export const renderBaHoldPrint = (data: BaHoldPrint): string => renderDocumentPrintHtml(buildBaHoldDocument(data));
