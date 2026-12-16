import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatSignedQuantity } from "@/lib/utils";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCStatusBadge } from "../../components/qc-ui";
import { round2 } from "../../qc-form";
import { IncomingLotStatus } from "./incoming-lot-status";
import { IncomingSamplingPlan } from "./incoming-sampling-plan";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

/** The quantities of each lot of one item: what arrived, what QC counted, and the difference. */
export function IncomingLotQuantities({ item, direct }: { item: Item; direct: boolean }) {
  const uom = item.rm.uom;
  return (
    <Table aria-label={`Perbandingan hitung ${item.rm.name}`} className="max-md:block max-md:[&_td]:px-2 max-md:[&_td]:py-1">
      <TableHeader className="max-md:sr-only">
        <TableRow>
          <TableHead>Lot / batch</TableHead>
          <TableHead className="text-right">Jumlah diterima</TableHead>
          <TableHead className="text-right">Hasil hitung</TableHead>
          <TableHead className="text-right">Selisih</TableHead>
          <TableHead className="text-right">Rencana Sampling</TableHead>
          <TableHead>Pekerjaan lot</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {item.lots.map((lot) => {
          // Counts arrive oldest first. The last one that no correction reversed is the present count.
          const count = lot.counted_at === null ? undefined : lot.counts.filter((entry) => !entry.reversed).at(-1);
          const counted = lot.counted_at === null ? null : count?.actual_qty ?? lot.accepted_qty;
          const difference = counted === null ? null : round2(counted - lot.received_qty);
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
                <span className="block text-xs text-muted-foreground md:hidden">Jumlah diterima</span>
                <QCQty value={lot.received_qty} uom={uom} />
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Hasil hitung</span>
                {counted === null ? "—" : <QCQty value={counted} uom={uom} />}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Selisih</span>
                {difference === null ? "—" : <span className={difference !== 0 ? "font-semibold tabular-nums text-warning" : "tabular-nums"}>{formatSignedQuantity(difference, uom)}</span>}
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
