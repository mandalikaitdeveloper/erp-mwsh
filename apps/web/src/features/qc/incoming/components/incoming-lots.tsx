import { ChevronDown, Undo2 } from "lucide-react";
import { Can } from "@/components/auth/can";
import type { PermissionKey } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCStatusBadge, formatAuditTime, formatBusinessDate, qty } from "@/features/qc/components/qc-ui";
import { QC_INCOMING_CORRECTION_KIND } from "@/features/qc/components/qc-labels";
import { QCItemIdentity, QCItemQty, qcItemName, qcItemUnitText, qcLineUnit, qcQty, qcSku } from "@/features/qc/components/qc-item-display";
import { canMatchSJ, countReference, countResultLabel, isCountableLot } from "../incoming-forms";
import { IncomingSamplingPlan, SamplingDecisionSummary } from "./incoming-sampling-plan";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];
export type IncomingCountCorrectionTarget = { kind: "COUNT"; sourceSlug: string; lotSlug: string; label: string };
export type IncomingReasonCorrectionTarget = { kind: "RECEIVE" | "DECISION"; sourceSlug: string; label: string };
export type IncomingCorrectionTarget = IncomingCountCorrectionTarget | IncomingReasonCorrectionTarget;

type HistoryProps = {
  correctable: (kind: QCIncomingCorrectionKindDTO) => boolean;
  correctionPermissions: (kind: QCIncomingCorrectionKindDTO) => PermissionKey[];
  onCorrect: (target: IncomingCorrectionTarget) => void;
};

function LotEvents({ lot, uom, correctable, correctionPermissions, onCorrect }: HistoryProps & {
  lot: Lot;
  uom: string | null;
}) {
  const corrected = new Set(lot.corrections.map((correction) => correction.source_event_slug));
  const receiveCorrected = corrected.has(lot.slug);
  const action = (target: IncomingCorrectionTarget, done: boolean) =>
    !done && correctable(target.kind) ? (
      <Can allOf={correctionPermissions(target.kind)}>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" aria-label={`Koreksi ${target.label}`} onClick={() => onCorrect(target)}>
          <Undo2 className="mr-1 size-3.5" aria-hidden /> Koreksi
        </Button>
      </Can>
    ) : null;

  return (
    <ul className="flex flex-col gap-1.5">
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
        <span>
          Terima awal {qty(lot.received_qty, uom)}
          {receiveCorrected && <span className="ml-2 font-semibold text-destructive">(dikoreksi)</span>}
        </span>
        {action({ kind: "RECEIVE", sourceSlug: lot.slug, label: `penerimaan lot ${lot.lot_code}` }, receiveCorrected)}
      </li>
      {lot.counts.map((count) => (
        <li key={count.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
          <span>
            Hitung {formatBusinessDate(count.occurred_on)}: {countResultLabel(count)} · aktual {qty(count.actual_qty, uom)} · delta{" "}
            <span className={count.delta_qty < 0 ? "font-semibold text-destructive" : "font-semibold"}>{qty(count.delta_qty, uom)}</span>
            {count.reason && <> · {count.reason}</>} · {count.created_by}
            {count.reversed && <span className="ml-2 font-semibold text-destructive">(dikoreksi)</span>}
          </span>
          {action({ kind: "COUNT", sourceSlug: count.slug, lotSlug: lot.slug, label: `hitung lot ${lot.lot_code} ${formatAuditTime(count.created_at)}` }, count.reversed)}
        </li>
      ))}
      {lot.decisions.map((decision) => (
        <li key={decision.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
          <span>
            Keputusan {formatBusinessDate(decision.occurred_on)}: GOOD {qty(decision.good_qty, uom)} · REJECT {qty(decision.reject_qty, uom)}
            {decision.reason && <> · {decision.reason}</>}
            {decision.notes && <> · {decision.notes}</>} · {decision.created_by}
            {decision.sampling_plan && <SamplingDecisionSummary plan={decision.sampling_plan} />}
            {decision.reversed && <span className="ml-2 font-semibold text-destructive">(dikoreksi)</span>}
          </span>
          {action({ kind: "DECISION", sourceSlug: decision.slug, label: `keputusan lot ${lot.lot_code} ${formatAuditTime(decision.created_at)}` }, decision.reversed)}
        </li>
      ))}
      {lot.corrections.map((correction) => (
        <li key={correction.slug} className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
          Koreksi {QC_INCOMING_CORRECTION_KIND[correction.kind]} {formatBusinessDate(correction.occurred_on)}: {correction.reason} · {correction.created_by}
        </li>
      ))}
    </ul>
  );
}

export function IncomingLotHistory({ items, ...actions }: HistoryProps & { items: Item[] }) {
  return items.flatMap((item) => item.lots.map((lot) => (
    <section key={lot.slug} className="space-y-2">
      <h3 className="text-sm font-semibold">{qcSku(item)} · {qcItemName(item)} · {lot.lot_code}</h3>
      <LotEvents lot={lot} uom={qcLineUnit(item)} {...actions} />
    </section>
  )));
}

function LotWork({ lot }: { lot: Lot }) {
  if (isCountableLot(lot)) return <QCStatusBadge label="Belum dihitung" tone="neutral" />;
  if (lot.counted_at === null) return <QCStatusBadge label="Penerimaan dikoreksi" tone="neutral" />;
  if (lot.hold_qty > 0) return <QCStatusBadge label="Siap dinilai" tone="warning" />;
  if (lot.outstanding_loan_qty > 0) return <QCStatusBadge label="Menunggu pinjaman" tone="info" />;
  return <QCStatusBadge label="Selesai diperiksa" tone="success" />;
}

function LotComparison({ item, direct }: { item: Item; direct: boolean }) {
  const uom = qcLineUnit(item);
  return (
    <Table aria-label={`Perbandingan hitung ${qcItemName(item)}`} className="max-md:block max-md:[&_td]:px-2 max-md:[&_td]:py-1">
      <TableHeader className="max-md:sr-only">
        <TableRow>
          <TableHead>Lot / batch</TableHead>
          <TableHead className="text-right">Acuan hitung</TableHead>
          <TableHead className="text-right">Hasil fisik</TableHead>
          <TableHead className="text-right">Selisih</TableHead>
          <TableHead className="text-right">Rencana Sampling</TableHead>
          <TableHead>Pekerjaan lot</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {item.lots.map((lot) => {
          // Counts arrive oldest first. Keep the recorded reference for historical counts and corrections.
          const activeCount = lot.counted_at === null ? undefined : lot.counts.filter((count) => !count.reversed).at(-1);
          const currentReference = countReference(item, lot);
          const reference = activeCount?.expected_qty ?? currentReference;
          const referenceLabel = activeCount?.matches_sj ? "Surat jalan"
            : reference !== currentReference ? "Acuan tersimpan"
            : canMatchSJ(item) ? "Surat jalan" : "Terima fisik";
          const actual = lot.counted_at === null ? null : activeCount?.actual_qty ?? lot.accepted_qty;
          const difference = actual === null ? null : Math.round((actual - reference) * 100) / 100;
          return (
            <TableRow key={lot.slug} className="max-md:grid max-md:grid-cols-2 max-md:py-2">
              <TableCell className="whitespace-normal break-words max-md:col-span-2">
                <strong>{lot.lot_code}</strong>
                {lot.supplier_batch && <span className="block text-xs text-muted-foreground">Batch {lot.supplier_batch}</span>}
                {lot.destination_warehouse && (
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    Tujuan <span className="font-semibold text-foreground">{lot.destination_warehouse.name}</span>
                    <QCStatusBadge label={lot.destination_warehouse.kind} tone="info" />
                  </span>
                )}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Acuan hitung</span>
                <QCItemQty row={item} value={reference} />
                <span className="block text-xs text-muted-foreground">{referenceLabel}</span>
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Hasil fisik</span>
                {actual === null ? "—" : <QCItemQty row={item} value={actual} />}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Selisih</span>
                {difference === null ? "—" : <span className={difference !== 0 ? "font-semibold text-warning" : undefined}>{difference > 0 ? "+" : ""}{qty(difference, uom)}</span>}
              </TableCell>
              <TableCell className="whitespace-normal text-right max-md:col-span-2">
                <span className="block text-left text-xs text-muted-foreground md:hidden">Rencana Sampling</span>
                <IncomingSamplingPlan plan={lot.sampling_plan} lot={lot} />
              </TableCell>
              <TableCell>
                <LotWork lot={lot} />
                {lot.counted_at && lot.hold_qty > 0 && <span className="block text-xs text-muted-foreground">{qty(lot.hold_qty, uom)} {direct ? "Menunggu keputusan QC" : "HOLD"}</span>}
                {/* BR39: the lot good_qty is its remaining GOOD at Gudang QC; the Penyerahan takes it from there (AC49, AC65). */}
                {lot.decisions.some((decision) => !decision.reversed) && (
                  <>
                    <span className="block text-xs font-semibold">Sisa GOOD {qcQty(item, lot.good_qty)}</span>
                    {qcItemUnitText(item, lot.good_qty) && <span className="block text-xs text-muted-foreground">{qcItemUnitText(item, lot.good_qty)}</span>}
                  </>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

// `direct` is a DIRECT incoming: its hold waits for the QC decision, it is not a HOLD balance (QA-B).
export function IncomingLots({ items, direct = false }: { items: Item[]; direct?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Belum ada item.</p>;
  return (
    <div className="flex flex-col gap-5">
      {items.map((item) => {
        const activeLots = item.lots.filter((lot) => lot.counted_at !== null || isCountableLot(lot));
        const countedLots = activeLots.filter((lot) => lot.counted_at !== null);
        const adjustment = countedLots.reduce((sum, lot) => sum + lot.accepted_qty - lot.received_qty, 0);
        return (
          <section key={item.slug} className="space-y-3" aria-label={`Item ${qcItemName(item)}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="break-words text-base font-semibold"><QCItemIdentity row={item} /></h3>
                <p className="text-sm text-muted-foreground">Jumlah surat jalan · {qcQty(item, item.sj_qty)}{qcItemUnitText(item, item.sj_qty) && <> {qcItemUnitText(item, item.sj_qty)}</>}</p>
              </div>
              {activeLots.length > 0 && <span className="text-xs text-muted-foreground">{countedLots.length} dari {activeLots.length} lot dihitung</span>}
            </div>
            {item.lots.length ? <LotComparison item={item} direct={direct} /> : <p className="text-sm text-muted-foreground">Belum diterima fisik.</p>}
            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" size="sm">Saldo dan transaksi · {qcItemName(item)}<ChevronDown aria-hidden /></Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-3 py-3">
                <p className="text-sm text-muted-foreground">Alokasi {qcQty(item, item.allocated_qty)} · Terima awal {qcQty(item, item.received_qty)} · Penyesuaian hitung {qcQty(item, adjustment)} · Terverifikasi {qcQty(item, item.accepted_qty)} · Selisih SJ {qcQty(item, item.difference_qty)}</p>
                {item.po_coverage && (
                  <dl role="group" aria-label={`Kuantitas PO ${qcItemName(item)}`} className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-3 sm:grid-cols-4">
                    {([["Dikirim", item.po_coverage.shipped_qty], ["Dalam QC", item.po_coverage.in_qc_qty], ["Diterima", item.po_coverage.received_qty], ["Open", item.po_coverage.open_qty]] as const).map(([label, value]) => (
                      <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{qcQty(item, value)}</dd></div>
                    ))}
                  </dl>
                )}
                {item.lots.map((lot) => (
                  <div key={lot.slug} className="space-y-2 rounded-md border border-border p-3">
                    <h4 className="text-sm font-semibold">{lot.lot_code}</h4>
                    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {([[direct ? "Menunggu keputusan QC" : "HOLD", lot.hold_qty], ["GOOD", lot.good_qty], ["GOOD bebas", lot.free_good_qty], ["REJECT", lot.reject_qty],
                        ["Teralokasi", lot.allocated_good_qty],
                        ["Pemakaian", lot.permanent_issue_qty], ["Pinjaman", lot.outstanding_loan_qty]] as const).map(([label, value]) => (
                        <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd><QCQty value={value} uom={qcLineUnit(item)} /></dd></div>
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
