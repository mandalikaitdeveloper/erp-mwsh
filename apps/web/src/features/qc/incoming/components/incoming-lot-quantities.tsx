import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatSignedQuantity } from "@/lib/utils";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCStatusBadge } from "../../components/qc-ui";
import { round2 } from "../../qc-form";
import { IncomingLotStatus } from "./incoming-lot-status";
import { IncomingSamplingPlan } from "./incoming-sampling-plan";
import { LotDocumentsMenu } from "./lot-documents-menu";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];

/** Where the stock of a lot is (lot-release BR1, BR5). A lot of the direct flow is at its destination; a lot without stock names no place. */
function LotPlace({ lot, qcWarehouse }: { lot: Lot; qcWarehouse: string }) {
  const destination = lot.destination_warehouse;
  const atDestination = lot.stock_place === "DESTINATION";
  const inStock = lot.hold_qty + lot.good_qty + lot.reject_qty > 0;
  return (
    <>
      {inStock && lot.stock_place === "QC_WAREHOUSE" && <span className="mt-1 block text-xs text-muted-foreground">Stok di <span className="font-semibold text-foreground">{qcWarehouse}</span></span>}
      {destination && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {atDestination && inStock ? "Stok di" : "Tujuan"} <span className="font-semibold text-foreground">{destination.name}</span>
          <QCStatusBadge label={destination.kind} tone="info" />
        </span>
      )}
    </>
  );
}

/** The quantities of each lot of one item: what arrived, what QC counted, and the difference. */
export function IncomingLotQuantities({ incoming, item, locked }: { incoming: ResponseQCIncomingDTO; item: Item; locked: boolean }) {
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
                <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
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
              <TableCell className="max-md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><IncomingLotStatus lot={lot} uom={uom} /></div>
                  <LotDocumentsMenu incoming={incoming} item={item} lot={lot} locked={locked} />
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
