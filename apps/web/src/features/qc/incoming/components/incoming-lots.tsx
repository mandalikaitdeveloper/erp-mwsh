import { Undo2 } from "lucide-react";
import { Can } from "@/components/auth/can";
import type { PermissionKey } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, formatAuditTime, formatBusinessDate, qty } from "../../components/qc-ui";
import { QC_INCOMING_CORRECTION_KIND } from "../../components/qc-labels";
import { countResultLabel } from "../incoming-forms";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];
export type IncomingCountCorrectionTarget = { kind: "COUNT"; sourceSlug: string; lotSlug: string; label: string };
export type IncomingReasonCorrectionTarget = { kind: "RECEIVE" | "DECISION"; sourceSlug: string; label: string };
export type IncomingCorrectionTarget = IncomingCountCorrectionTarget | IncomingReasonCorrectionTarget;

const cell = "border border-border px-2 py-1.5 text-right font-mono text-xs tabular-nums";
const head = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";

function LotEvents({ lot, uom, correctable, correctionPermissions, onCorrect }: {
  lot: Lot;
  uom: string | null;
  correctable: (kind: QCIncomingCorrectionKindDTO) => boolean;
  correctionPermissions: (kind: QCIncomingCorrectionKindDTO) => PermissionKey[];
  onCorrect: (target: IncomingCorrectionTarget) => void;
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

// One block per PO item: SJ, allocation, receipt, and verified quantity, then the lots with their condition balances.
export function IncomingLots({ items, correctable, correctionPermissions, onCorrect }: {
  items: Item[];
  correctable: (kind: QCIncomingCorrectionKindDTO) => boolean;
  correctionPermissions: (kind: QCIncomingCorrectionKindDTO) => PermissionKey[];
  onCorrect: (target: IncomingCorrectionTarget) => void;
}) {
  if (items.length === 0) return <p className="text-xs text-muted-foreground">Belum ada item.</p>;
  return (
    <div className="flex flex-col gap-5">
      {items.map((item) => (
        <section key={item.slug} className="flex flex-col gap-2" aria-label={`Item ${item.rm.name}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-foreground">
              {item.rm.name} <span className="text-[10px] font-semibold text-muted-foreground">{item.rm.code ?? ""}</span>
            </p>
            <p className="text-xs text-muted-foreground">
              SJ <QCQty value={item.sj_qty} uom={item.rm.uom} /> · Alokasi <QCQty value={item.allocated_qty} uom={item.rm.uom} /> · Terima{" "}
              <QCQty value={item.received_qty} uom={item.rm.uom} /> · Terverifikasi <QCQty value={item.accepted_qty} uom={item.rm.uom} /> · Selisih SJ{" "}
              <QCQty value={item.difference_qty} uom={item.rm.uom} className={item.difference_qty < 0 ? "font-bold text-destructive" : ""} />
            </p>
          </div>
          {item.po_coverage && (
            <dl role="group" aria-label={`Kuantitas PO ${item.rm.name}`} className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs sm:grid-cols-4">
              {([["Dikirim", item.po_coverage.shipped_qty], ["Dalam QC", item.po_coverage.in_qc_qty], ["Diterima", item.po_coverage.received_qty], ["Open", item.po_coverage.open_qty]] as const).map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <dt className="font-bold text-muted-foreground">{label}</dt>
                  <dd className="font-mono tabular-nums">{qty(value, item.rm.uom)}</dd>
                </div>
              ))}
            </dl>
          )}
          {item.lots.length === 0 ? (
            <p className="text-xs text-muted-foreground">Belum diterima fisik.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {["Lot", "Batch", "Diterima", "Terverifikasi", "HOLD", "GOOD", "GOOD bebas", "REJECT", "Pemakaian", "Pinjaman", "Diserahkan"].map((label) => (
                      <TableHead key={label} className={head}>{label}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {item.lots.map((lot) => (
                    <TableRow key={lot.slug}>
                      <TableCell className="border border-border px-2 py-1.5 text-xs font-bold">
                        <span className="font-mono">{lot.lot_code}</span>
                        <span className="block text-[9px] font-normal text-muted-foreground">
                          {lot.counted_at ? `Dihitung ${formatAuditTime(lot.counted_at)}` : "Belum dihitung"}
                        </span>
                      </TableCell>
                      <TableCell className="border border-border px-2 py-1.5 text-xs">{lot.supplier_batch ?? "—"}</TableCell>
                      <TableCell className={cell}>{qty(lot.received_qty)}</TableCell>
                      <TableCell className={cell}>{qty(lot.accepted_qty)}</TableCell>
                      <TableCell className={`${cell} text-warning`}>{qty(lot.hold_qty)}</TableCell>
                      <TableCell className={`${cell} text-success`}>{qty(lot.good_qty)}</TableCell>
                      <TableCell className={cell}>{qty(lot.free_good_qty)}</TableCell>
                      <TableCell className={`${cell} text-destructive`}>{qty(lot.reject_qty)}</TableCell>
                      <TableCell className={cell}>{qty(lot.permanent_issue_qty)}</TableCell>
                      <TableCell className={cell}>{qty(lot.outstanding_loan_qty)}</TableCell>
                      <TableCell className={cell}>{qty(lot.handed_over_qty)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {item.lots.map((lot) => (
            <div key={lot.slug} className="flex flex-col gap-1">
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Riwayat lot {lot.lot_code}</p>
              <LotEvents lot={lot} uom={item.rm.uom} correctable={correctable} correctionPermissions={correctionPermissions} onCorrect={onCorrect} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
