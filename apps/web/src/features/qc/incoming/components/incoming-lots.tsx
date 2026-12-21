import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCItemIdentity, qcItemName, qcItemUnitText, qcQty, qcSku } from "@/features/qc/components/qc-item-display";
import { QCQty } from "@/features/qc/components/qc-ui";
import { formatBusinessDate, qty } from "@/features/qc/qc-format";
import { QC_INCOMING_CORRECTION_KIND } from "@/features/qc/components/qc-labels";
import { isCountableLot } from "../incoming-count-forms";
import { IncomingCountHistory } from "./incoming-count-history";
import { IncomingDecisionHistory } from "./incoming-decision-history";
import type { IncomingHistoryActions } from "./incoming-history-row";
import { IncomingLotQuantities } from "./incoming-lot-quantities";
import type { LotActions } from "./incoming-lot-work";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];

/** The balances of one lot. BR50: "HOLD" names only an open HOLD. A lot of the direct flow has no Penyerahan, and its REJECT stays at the destination. */
function lotBalances(lot: Lot): [string, number][] {
  const inQc = lot.stock_place === "QC_WAREHOUSE";
  return [
    [lot.quality_status === "HOLD" ? "HOLD" : "Belum diputuskan", lot.hold_qty],
    ["GOOD", lot.good_qty],
    ["GOOD bebas", lot.free_good_qty],
    [inQc ? "ISSUE di Gudang Issue QC" : "ISSUE", lot.reject_qty],
    ...(inQc ? [["Dapat diserahkan", lot.available_qty], ["Sudah diserahkan", lot.handed_over_qty]] satisfies [string, number][] : []),
    ["Menunggu diterima gudang", lot.allocated_good_qty],
    ["Pemakaian", lot.permanent_issue_qty],
    ["Pinjaman", lot.outstanding_loan_qty],
  ];
}

function LotEvents({ incoming, lot, uom, ...actions }: IncomingHistoryActions & { incoming: ResponseQCIncomingDTO; lot: Lot; uom: string | null }) {
  return (
    <ul className="flex flex-col gap-1.5">
      <IncomingCountHistory lot={lot} uom={uom} {...actions} />
      <IncomingDecisionHistory incoming={incoming} lot={lot} uom={uom} {...actions} />
      {lot.corrections.map((correction) => (
        <li key={correction.slug} className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
          Koreksi {QC_INCOMING_CORRECTION_KIND[correction.kind]} {formatBusinessDate(correction.occurred_on)}: {correction.reason} · {correction.created_by}
        </li>
      ))}
    </ul>
  );
}

export function IncomingLotHistory({ incoming, ...actions }: IncomingHistoryActions & { incoming: ResponseQCIncomingDTO }) {
  return (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => (
    <section key={lot.slug} className="space-y-2">
      <h3 className="text-sm font-semibold">{qcSku(item)} · {qcItemName(item)} · {lot.lot_code}</h3>
      <LotEvents incoming={incoming} lot={lot} uom={item.unit.name} {...actions} />
    </section>
  )));
}

/** `locked`: a save of this Incoming has an unknown result, so the documents of a lot start no write. */
export function IncomingLots({ incoming, locked = false, actions = {} }: { incoming: ResponseQCIncomingDTO; locked?: boolean; actions?: LotActions }) {
  const items = incoming.items ?? [];
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Belum ada item.</p>;
  return (
    <div className="flex flex-col gap-5">
      {items.map((item) => {
        const activeLots = item.lots.filter((lot) => lot.counted_at !== null || isCountableLot(lot));
        const countedLots = activeLots.filter((lot) => lot.counted_at !== null);
        const adjustment = countedLots.reduce((sum, lot) => sum + lot.accepted_qty - lot.received_qty, 0);
        return (
          <section key={item.slug} className="space-y-3" aria-label={`Item ${item.item.name}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="break-words text-base font-semibold"><QCItemIdentity row={item} /></h3>
                <p className="text-sm text-muted-foreground">{incoming.shipment ? "Jumlah dikirim supplier" : "Jumlah surat jalan"} · {qcQty(item, item.delivery_note_qty)}{qcItemUnitText(item, item.delivery_note_qty) && <> {qcItemUnitText(item, item.delivery_note_qty)}</>}</p>
              </div>
              {activeLots.length > 0 && <span className="text-xs text-muted-foreground">{countedLots.length} dari {activeLots.length} lot dihitung</span>}
            </div>
            {item.lots.length ? <IncomingLotQuantities incoming={incoming} item={item} locked={locked} actions={actions} /> : <p className="text-sm text-muted-foreground">Belum diterima fisik.</p>}
            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="h-auto min-h-8 max-w-full justify-start text-left whitespace-normal max-sm:min-h-11">Saldo dan transaksi · {item.item.name}<ChevronDown aria-hidden /></Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-3 py-3">
                <p className="text-sm text-muted-foreground">Alokasi {qty(item.allocated_qty, item.unit.name)} · Terima awal {qty(item.received_qty, item.unit.name)} · Penyesuaian hitung {qty(adjustment, item.unit.name)} · Terverifikasi {qty(item.accepted_qty, item.unit.name)} · Selisih SJ {qty(item.difference_qty, item.unit.name)}</p>
                {item.po_coverage && (
                  <dl role="group" aria-label={`Kuantitas PO ${item.item.name}`} className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-3 sm:grid-cols-4">
                    {([["Dikirim", item.po_coverage.shipped_qty], ["Dalam QC", item.po_coverage.in_qc_qty], ["Diterima", item.po_coverage.received_qty], ["Open", item.po_coverage.open_qty]] as const).map(([label, value]) => (
                      <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{qty(value, item.unit.name)}</dd></div>
                    ))}
                  </dl>
                )}
                {item.lots.map((lot) => (
                  <div key={lot.slug} className="space-y-2 rounded-md border border-border p-3">
                    <h4 className="text-sm font-semibold">{lot.lot_code}</h4>
                    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {lotBalances(lot).map(([label, value]) => (
                        <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd><QCQty value={value} uom={item.unit.name} /></dd></div>
                      ))}
                    </dl>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>
          </section>
        );
      })}
    </div>
  );
}
