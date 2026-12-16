import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCStatusBadge, qty } from "../../components/qc-ui";
import { round2 } from "../../qc-form";
import { canMatchSJ, countReference } from "../incoming-count-forms";
import { IncomingLotStatus } from "./incoming-lot-status";
import { IncomingSamplingPlan } from "./incoming-sampling-plan";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

/** The quantities of each lot of one item: the reference, the count, and their difference. */
export function IncomingLotQuantities({ item, direct }: { item: Item; direct: boolean }) {
  const uom = item.rm.uom;
  return (
    <Table aria-label={`Perbandingan hitung ${item.rm.name}`} className="max-md:block max-md:[&_td]:px-2 max-md:[&_td]:py-1">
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
          const difference = actual === null ? null : round2(actual - reference);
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
                <QCQty value={reference} uom={uom} />
                <span className="block text-xs text-muted-foreground">{referenceLabel}</span>
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Hasil fisik</span>
                {actual === null ? "—" : <QCQty value={actual} uom={uom} />}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Selisih</span>
                {difference === null ? "—" : <span className={difference !== 0 ? "font-semibold text-warning" : undefined}>{difference > 0 ? "+" : ""}{qty(difference, uom)}</span>}
              </TableCell>
              <TableCell className="whitespace-normal text-right max-md:col-span-2">
                <span className="block text-left text-xs text-muted-foreground md:hidden">Rencana Sampling</span>
                <IncomingSamplingPlan plan={lot.sampling_plan} />
              </TableCell>
              <TableCell>
                <IncomingLotStatus lot={lot} uom={uom} direct={direct} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
