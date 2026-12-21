import { escapeHtml } from "@/lib/utils/print-report";
import { activeDecisions, type LotPrint } from "./lot-document";

/** BR11: a lot label goes on one box, and a print has at most 1.000 of them. */
export const LOT_LABEL_MAX = 1000;

export type LotLabel = { status: "RELEASE"; date: string; item_name: string; lot_code: string };

/** The four texts of a Label QC (BR10). The date is the one of the last decision that released goods. */
export function lotLabel({ item, lot }: Pick<LotPrint, "item" | "lot">): LotLabel {
  const released = activeDecisions(lot).filter((decision) => decision.good_qty > 0).at(-1);
  const date = released ? released.occurred_on.split("-").reverse().join("/") : "";
  return { status: "RELEASE", date, item_name: item.item.name, lot_code: lot.lot_code };
}

/** One label is one page of 2,5 × 2,5 cm for the label printer (D6). Black only: a thermal printer has no gray. */
export function renderLotLabelPrint(label: LotLabel, count: number): string {
  const page = `<section class="label"><b>${escapeHtml(label.status)}</b><span>${escapeHtml(label.date)}</span><p>${escapeHtml(label.item_name)}</p><span class="lot">${escapeHtml(label.lot_code)}</span></section>`;
  return `<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8" />
    <title>Label QC ${escapeHtml(label.lot_code)}</title>
    <style>
        @page { size: 25mm 25mm; margin: 0; }
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
        .label { width: 25mm; height: 25mm; padding: 1.5mm; overflow: hidden; display: flex; flex-direction: column; font-size: 6pt; line-height: 1.15; break-after: page; page-break-after: always; }
        .label:last-of-type { break-after: auto; page-break-after: auto; }
        .label b { font-size: 9pt; line-height: 1; }
        .label p { margin: 0.5mm 0; flex: 1; min-height: 0; overflow: hidden; overflow-wrap: anywhere; font-weight: 700; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; }
        .label .lot { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    </style>
</head>
<body>${page.repeat(count)}
    <script>
        window.addEventListener("load", () => {
            setTimeout(() => window.print(), 200);
        });
    </script>
</body>
</html>`;
}
