import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatAuditTime, formatBusinessDate, qty } from "../../components/qc-ui";
import { countResultLabel } from "../incoming-count-forms";
import { IncomingHistoryRow, type IncomingHistoryActions } from "./incoming-history-row";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

/** The receipt and the counts of one lot, as rows of its history. */
export function IncomingCountHistory({ lot, uom, ...actions }: IncomingHistoryActions & { lot: Lot; uom: string | null }) {
  return (
    <>
      <IncomingHistoryRow {...actions} target={{ kind: "RECEIVE", sourceSlug: lot.slug, label: `penerimaan lot ${lot.lot_code}` }}
        corrected={lot.corrections.some((correction) => correction.source_event_slug === lot.slug)}>
        Terima awal {qty(lot.received_qty, uom)}
      </IncomingHistoryRow>
      {lot.counts.map((count) => (
        <IncomingHistoryRow key={count.slug} {...actions} corrected={count.reversed}
          target={{ kind: "COUNT", sourceSlug: count.slug, lotSlug: lot.slug, label: `hitung lot ${lot.lot_code} ${formatAuditTime(count.created_at)}` }}>
          Hitung {formatBusinessDate(count.occurred_on)}: {countResultLabel(count)} · aktual {qty(count.actual_qty, uom)} · delta{" "}
          <span className={count.delta_qty < 0 ? "font-semibold text-destructive" : "font-semibold"}>{qty(count.delta_qty, uom)}</span>
          {count.reason && <> · {count.reason}</>} · {count.created_by}
        </IncomingHistoryRow>
      ))}
    </>
  );
}
