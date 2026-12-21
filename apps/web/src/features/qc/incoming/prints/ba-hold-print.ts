import { renderDocumentPrintHtml, type PrintDocumentOptions } from "@/lib/utils/print-report";
import { qty } from "@/features/qc/qc-format";
import { holdSample, type IncomingLot } from "../incoming-decision-forms";
import { BA_FINDINGS_TITLE, BA_PHOTOS_TITLE, baForm, defectTotal, lotSourceFieldsWithoutItem, planFields, type LotPrint } from "./lot-document";

type Hold = IncomingLot["decisions"][number];

/** The short-lived address of each photo, by photo slug. The caller reads them just before the print. */
export type BaPhotoLinks = ReadonlyMap<string, string>;

export type BaHoldPrint = LotPrint & { hold: Hold; photoLinks?: BaPhotoLinks };

const firstDecision = ({ hold, lot }: Pick<BaHoldPrint, "hold" | "lot">) => lot.decisions.find((decision) => decision.slug === hold.sample_decision_slug);

/** The baris cacat that the BA shows: the sample of the HOLD, or of the first decision for a held rest (BR57). */
function shownSample(data: Pick<BaHoldPrint, "hold" | "lot">) {
  return holdSample(data.hold, firstDecision(data));
}

/** The decision whose lines the BA shows, so its photos are the printed ones (final-decision BR52, lot-inspection BR44). */
export function baHoldPhotoDecisionSlug(data: Pick<BaHoldPrint, "hold" | "lot">): string {
  const first = firstDecision(data);
  return first && !data.hold.defects.some((defect) => defect.source === "SAMPLE") ? first.slug : data.hold.slug;
}

const byPosition = <T extends { position: number }>(items: readonly T[]): T[] => [...items].sort((a, b) => a.position - b.position);

/** The photos that the BA prints, in print order. */
export const baHoldPhotoSlugs = (data: Pick<BaHoldPrint, "hold" | "lot">): string[] =>
  shownSample(data).defects.flatMap((defect) => byPosition(defect.photos).map((photo) => photo.slug));

/**
 * The Berita Acara of one HOLD in the layout of form FRM-QC-11 (BR51). It keeps the quantity that the HOLD stored, also after a
 * correction or a new count (BR57). The ERP fields that the form has not got stay in the identity block (user decision 2026-12-19).
 */
export function buildBaHoldDocument({ hold, photoLinks = new Map(), ...source }: BaHoldPrint): PrintDocumentOptions {
  const { plan, defectQty, defects } = shownSample({ hold, lot: source.lot });
  const uom = source.item.unit.name;
  let photoNumber = 0;
  return {
    ...baForm({ item: source.item, occurredOn: hold.occurred_on, heldQty: qty(hold.held_qty ?? 0, uom), note: hold.notes }),
    documentNumber: hold.ba_number ?? "—",
    status: "HOLD",
    watermark: hold.reversed ? "DIBATALKAN" : null,
    fields: [
      ...lotSourceFieldsWithoutItem(source),
      ...planFields(plan),
      { label: "Jumlah cacat", value: defectTotal(defectQty, plan, uom) },
      { label: "Alasan menahan", value: hold.deviation_reason },
    ],
    sections: [{
      title: BA_FINDINGS_TITLE,
      columns: [{ key: "no", label: "No" }, { key: "reason", label: "Temuan" }, { key: "defect_qty", label: "Jumlah", align: "right" }, { key: "photos", label: "Foto", align: "right" }],
      rows: defects.length > 0
        ? defects.map((defect, index) => ({ no: index + 1, reason: defect.reason, defect_qty: qty(defect.defect_qty, plan ? null : uom), photos: defect.photos.length }))
        : [{ reason: "Tidak ada cacat" }],
    }],
    photos: {
      title: BA_PHOTOS_TITLE,
      items: defects.flatMap((defect) => byPosition(defect.photos).map((photo) => ({
        src: photoLinks.get(photo.slug) ?? "",
        caption: `Foto ${++photoNumber}. ${defect.reason}`,
      }))),
    },
  };
}

export const renderBaHoldPrint = (data: BaHoldPrint): string => renderDocumentPrintHtml(buildBaHoldDocument(data));
