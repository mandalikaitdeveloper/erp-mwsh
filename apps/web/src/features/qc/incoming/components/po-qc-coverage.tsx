import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { lineItemName, lineSku } from "@/features/purchase/po/po-item-display";
import { PoItemTypeChip } from "@/features/purchase/po/components/po-item-type-chip";
import { useIncomingList } from "../use.incoming";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { QCSjText, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatSjDate, formatSjNumber, qty } from "@/features/qc/qc-format";

const head = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";
const num = "border border-border px-2 py-1.5 text-right font-mono text-xs tabular-nums";

// Arrivals of one PO, so Purchase can trace a shortage to its count and to the follow-up delivery.
function PurchaseOrderIncomingList({ poSlug }: { poSlug: string }) {
  const { data, isLoading, isError } = useIncomingList({ po_slug: poSlug, take: 50 });
  if (isLoading) return <p className="text-xs text-muted-foreground">Memuat kedatangan…</p>;
  if (isError) return <p role="alert" className="text-xs text-destructive">Gagal memuat kedatangan PO.</p>;
  const rows = data?.items ?? [];
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">Belum ada kedatangan untuk PO ini.</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {rows.map((incoming) => {
        const status = INCOMING_STATUS[incoming.status];
        return (
          <li key={incoming.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs">
            <span>
              <Link to="/qc/incoming/$slug" params={{ slug: incoming.slug }} className="font-mono font-bold text-info hover:underline">
                {incoming.incoming_number}
              </Link>{" "}
              · {incoming.delivery_note_number
                ? <QCSjText text={`SJ ${formatSjNumber(incoming.delivery_note_number)} (${formatSjDate(incoming.delivery_note_date)})`} internal={incoming.delivery_note_number_internal} />
                : "SJ belum diisi"} · terverifikasi {qty(incoming.summary.accepted_qty)}
              {incoming.summary.count_adjustment_qty !== 0 && <> · koreksi hitung {qty(incoming.summary.count_adjustment_qty)}</>}
            </span>
            <QCStatusBadge label={status.label} tone={status.tone} />
          </li>
        );
      })}
    </ul>
  );
}

// PO Open view of QC: active arrivals, quantity received through QC, physical quantity in QC, and supplier remainder.
export function PurchaseOrderQCCoverage({ po }: { po: ResponsePurchaseOrderDTO }) {
  const { has } = usePermissions();
  const items = po.items ?? [];
  // The four quantities of the one coverage source (BR15). A PO read without them keeps the earlier QC table.
  const quantities = po.item_quantities ?? null;
  if (po.status === "DRAFT" || po.status === "PENDING_APPROVAL" || items.length === 0) return null;
  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader>
        <CardTitle className="text-sm font-bold">{quantities ? "Item PO" : "QC Incoming dan Sisa Supplier"}</CardTitle>
        <p className="text-xs text-muted-foreground">Stok di QC (belum diputuskan, GOOD, ISSUE) belum menjadi stok operasional. Pemakaian sampel tidak membuka sisa supplier.</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {quantities ? (
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableCaption className="sr-only">Kuantitas per item PO</TableCaption>
              <TableHeader>
                <TableRow>
                  {["SKU", "Nama", "Dipesan", "Dikirim", "Dalam QC", "Diterima", "Open"].map((label) => (
                    <TableHead key={label} className={head}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const row = quantities[item.slug];
                  return (
                    <TableRow key={item.slug}>
                      <TableCell className="border border-border px-2 py-1.5 font-mono text-xs font-bold">{lineSku(item)}</TableCell>
                      <TableCell className="border border-border px-2 py-1.5 text-xs font-bold">{lineItemName(item)}<PoItemTypeChip type={item.item?.type} /></TableCell>
                      <TableCell className={num}>{qty(item.ordered_qty, item.unit?.name)}</TableCell>
                      <TableCell className={num}>{row ? qty(row.shipped_qty) : "—"}</TableCell>
                      <TableCell className={num}>{row ? qty(row.in_qc_qty) : "—"}</TableCell>
                      <TableCell className={num}>{row ? qty(row.received_qty) : "—"}</TableCell>
                      <TableCell className={`${num} font-bold text-info`}>{row ? qty(row.open_qty) : "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableCaption className="sr-only">Coverage QC per item PO</TableCaption>
              <TableHeader>
                <TableRow>
                  {["SKU", "Nama", "Order", "Kedatangan aktif", "Diterima QC", "Koreksi hitung", "Dalam QC", "Sisa supplier"].map((label) => (
                    <TableHead key={label} className={head}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.slug}>
                    <TableCell className="border border-border px-2 py-1.5 font-mono text-xs font-bold">{lineSku(item)}</TableCell>
                    <TableCell className="border border-border px-2 py-1.5 text-xs font-bold">{lineItemName(item)}<PoItemTypeChip type={item.item?.type} /></TableCell>
                    <TableCell className={num}>{qty(item.ordered_qty, item.unit?.name)}</TableCell>
                    <TableCell className={num}>{item.qc ? qty(item.qc.active_incoming_qty) : "—"}</TableCell>
                    <TableCell className={num}>{item.qc ? qty(item.qc.received_qc_qty) : "—"}</TableCell>
                    <TableCell className={`${num} ${(item.qc?.count_adjustment_qty ?? 0) < 0 ? "text-destructive" : ""}`}>
                      {item.qc ? qty(item.qc.count_adjustment_qty) : "—"}
                    </TableCell>
                    <TableCell className={num}>{item.qc ? qty(item.qc.in_qc_qty) : "—"}</TableCell>
                    <TableCell className={`${num} font-bold text-info`}>{qty(item.qc?.supplier_open_qty ?? item.open_qty)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {has(PERMISSIONS.qc.incomingRead) && <PurchaseOrderIncomingList poSlug={po.slug} />}
      </CardContent>
    </Card>
  );
}
