import { Fragment } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatSignedQuantity } from "@/lib/utils";
import { openedBoxes } from "@erp/shared/qc/incoming/count-calculation";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCItemQty, qcItemUnitText, qcQty } from "@/features/qc/components/qc-item-display";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { round2 } from "@/features/qc/qc-form";
import { HoldBaButton } from "./hold-ba-button";
import { IncomingLotWork, type LotActions } from "./incoming-lot-work";
import { IncomingSamplingPlan } from "./incoming-sampling-plan";
import { InternalBatchBadge } from "./internal-batch-badge";
import { LotDocumentsMenu } from "./lot-documents-menu";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type Lot = Item["lots"][number];

/** Where the stock of a lot is (lot-release BR1, BR5). A lot of the direct flow is at its destination; a lot without stock names no place. */
export function LotPlace({ lot, qcWarehouse }: { lot: Lot; qcWarehouse: string }) {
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

/** "11 dari 100 box": the boxes that QC opens for Cek Kuantitas (final-decision BR1). A counted lot shows the number of its count. */
function OpenedBoxes({ lot, opened }: { lot: Lot; opened: number | null | undefined }) {
  const total = (lot.packing_lines ?? []).reduce((sum, line) => sum + line.box_count, 0);
  if (opened) return <>{formatQuantity(opened)}{lot.total_box_count ? ` dari ${formatQuantity(lot.total_box_count)}` : ""} box</>;
  if (total === 0) return <>—</>;
  return <>{formatQuantity(openedBoxes(total, 0))} dari {formatQuantity(total)} box<span className="block text-xs text-muted-foreground">√{formatQuantity(total)} + 1, dibulatkan ke atas</span></>;
}

/**
 * Two rows per lot of one item: what arrived, what QC counted, and the difference; then its checks with their buttons and
 * its documents (final-decision BR28).
 */
export function IncomingLotQuantities({ incoming, item, locked, actions }: { incoming: ResponseQCIncomingDTO; item: Item; locked: boolean; actions: LotActions }) {
  const uom = item.unit.name;
  return (
    <Table aria-label={`Perbandingan hitung ${item.item.name}`} className="max-md:block [&_td]:align-top [&_td]:text-sm max-md:[&_td]:px-2 max-md:[&_td]:py-1">
      <TableHeader className="max-md:sr-only">
        <TableRow>
          <TableHead>Lot / batch</TableHead>
          <TableHead className="text-right">Jumlah diterima</TableHead>
          <TableHead className="text-right">Hasil hitung</TableHead>
          <TableHead className="text-right">Selisih</TableHead>
          <TableHead className="text-right">Box dibuka</TableHead>
          <TableHead>Rencana Sampling</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="max-md:block">
        {item.lots.map((lot) => {
          // Counts arrive oldest first. The last one that no correction reversed is the present count.
          const count = lot.counted_at === null ? undefined : lot.counts.filter((entry) => !entry.reversed).at(-1);
          const counted = lot.counted_at === null ? null : count?.actual_qty ?? lot.accepted_qty;
          const difference = counted === null ? null : round2(counted - lot.received_qty);
          return (
            <Fragment key={lot.slug}>
            <TableRow className="border-b-0 hover:bg-transparent max-md:grid max-md:grid-cols-2 max-md:pt-2">
              <TableCell className="whitespace-normal break-words max-md:col-span-2">
                <strong>{lot.lot_code}</strong>
                {/* An internal number has the muted mark beside it (final-decision BR60). */}
                {lot.supplier_batch ? (
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="whitespace-pre-wrap">Batch {lot.supplier_batch}</span>
                    {lot.supplier_batch_internal === true && <InternalBatchBadge />}
                  </span>
                ) : isLotBatchOpen(lot) && <span className="block text-xs text-muted-foreground">Batch belum diisi</span>}
                <LotPlace lot={lot} qcWarehouse={incoming.qc_warehouse.name} />
                {/* BR39: the lot good_qty is its remaining GOOD at Gudang QC; the Penyerahan takes it from there (AC49, AC65). */}
                {lot.decisions.some((decision) => !decision.reversed) && (
                  <>
                    <span className="block text-xs font-semibold">Sisa GOOD {qcQty(item, lot.good_qty)}</span>
                    {qcItemUnitText(item, lot.good_qty) && <span className="block text-xs text-muted-foreground">{qcItemUnitText(item, lot.good_qty)}</span>}
                  </>
                )}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Jumlah diterima</span>
                <QCItemQty row={item} value={lot.received_qty} />
                {lot.packing_lines?.map((line, index) => (
                  <span key={index} className="block text-xs tabular-nums text-muted-foreground">{formatQuantity(line.box_count)} box @ {formatQuantity(line.box_content_qty)}</span>
                ))}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Hasil hitung</span>
                {counted === null ? "—" : <QCItemQty row={item} value={counted} />}
                {/* special-test BR11, BR22: the destroyed units left the lot, so its undecided quantity is lower than the count. */}
                {lot.special_sample_qty ? <span className="block text-xs tabular-nums text-muted-foreground">Keluar untuk uji khusus {qcQty(item, lot.special_sample_qty)}</span> : null}
              </TableCell>
              <TableCell className="md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Selisih</span>
                {difference === null ? "—" : <span className={difference !== 0 ? "font-semibold tabular-nums text-warning" : "tabular-nums"}>{formatSignedQuantity(difference, uom)}</span>}
              </TableCell>
              <TableCell className="tabular-nums md:text-right">
                <span className="block text-xs text-muted-foreground md:hidden">Box dibuka</span>
                <OpenedBoxes lot={lot} opened={count?.opened_box_count} />
              </TableCell>
              <TableCell className="whitespace-normal max-md:col-span-2">
                <span className="block text-xs text-muted-foreground md:hidden">Rencana Sampling</span>
                <IncomingSamplingPlan plan={lot.sampling_plan} />
              </TableCell>
            </TableRow>
            <TableRow className="hover:bg-transparent max-md:block max-md:pb-2">
              <TableCell colSpan={6} className="whitespace-normal pt-0 max-md:block">
                <div className="flex flex-wrap items-start gap-2 lg:flex-nowrap">
                  <IncomingLotWork lot={lot} uom={uom} actions={actions}
                    countBa={<HoldBaButton check="count" incoming={incoming} item={item} lot={lot} />} qualityBa={<HoldBaButton check="quality" incoming={incoming} item={item} lot={lot} />} />
                  <div className="ml-auto lg:py-2"><LotDocumentsMenu incoming={incoming} item={item} lot={lot} locked={locked} /></div>
                </div>
              </TableCell>
            </TableRow>
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
