import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatQuantity } from "@/lib/utils";
import { round2 } from "../qc-form";
import type { CountFormLot } from "./incoming-count-form.schema";

/** One lot as the count dialogs show it. */
export type CountLot = CountFormLot & { lot_code: string; label: string; countable: boolean };

export const countLots = (incoming: ResponseQCIncomingDTO): CountLot[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({
    slug: lot.slug, version: lot.version, unit: item.rm.uom, received_qty: lot.received_qty, surplus_remainder_qty: lot.surplus_remainder_qty,
    lot_code: lot.lot_code, label: `${item.rm.name} · ${lot.lot_code}`, countable: isCountableLot(lot),
  })));

/** "+60", "−2", or "0", with the unit. */
export const signedQty = (value: number, unit?: string | null): string =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatQuantity(Math.abs(value))}${unit ? ` ${unit}` : ""}`;

type BreakdownLine = {
  box_content_qty: number;
  normal_box_count: number;
  remainder_qty: number | null;
  findings: readonly { box_count: number; content_qty: number; effect_qty: number; is_remainder_box: boolean }[];
};
export type CountBreakdownRow = { kind: "Box normal" | "Temuan" | "Box sisa"; box_count: number; content_qty: number; quantity: number };

/** The boxes of a count by their contents. A weight within T counts as a normal box, so it has no row (BR4, BR18). */
export function countBreakdown(lines: readonly BreakdownLine[]): CountBreakdownRow[] {
  const row = (kind: CountBreakdownRow["kind"], box_count: number, content_qty: number): CountBreakdownRow =>
    ({ kind, box_count, content_qty, quantity: round2(box_count * content_qty) });
  return lines.flatMap((line) => {
    const found = line.findings.filter((finding) => finding.effect_qty !== 0);
    return [
      ...(line.normal_box_count > 0 ? [row("Box normal", line.normal_box_count, line.box_content_qty)] : []),
      ...found.map((finding) => row(finding.is_remainder_box ? "Box sisa" : "Temuan", finding.box_count, finding.content_qty)),
      ...(line.remainder_qty !== null && !found.some((finding) => finding.is_remainder_box) ? [row("Box sisa", 1, line.remainder_qty)] : []),
    ];
  });
}

/** "34 box fisik (34 @ 30, box sisa 10)": the physical boxes of a count with their contents. */
export function countBoxText(lines: readonly { box_content_qty: number; box_count: number; remainder_qty: number | null }[]): string {
  const parts = lines.flatMap((line) => [
    `${formatQuantity(line.box_count)} @ ${formatQuantity(line.box_content_qty)}`,
    ...(line.remainder_qty === null ? [] : [`box sisa ${formatQuantity(line.remainder_qty)}`]),
  ]);
  return `${formatQuantity(lines.reduce((sum, line) => sum + line.box_count, 0))} box fisik (${parts.join(", ")})`;
}

export const isCountableLot = (lot: {
  slug: string;
  counted_at: Date | null;
  corrections: readonly { kind: string; source_event_slug: string }[];
}): boolean =>
  lot.counted_at === null && !lot.corrections.some((correction) =>
    correction.kind === "RECEIVE" && correction.source_event_slug === lot.slug,
  );
