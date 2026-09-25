import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ResponsePurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { Link } from "@tanstack/react-router";

type DiscrepancyTableItem = Omit<ResponsePurchaseOrderDiscrepancyDTO, "po_date" | "last_receipt_date"> & {
  po_date: Date | string;
  last_receipt_date: Date | string;
};

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

export function PurchaseOrderDiscrepancyTable({ items, isLoading, page, pageCount, onPageChange }: { items: DiscrepancyTableItem[]; isLoading: boolean; page: number; pageCount: number; onPageChange: (page: number) => void }) {
  if (isLoading) return <div className="rounded-md border border-border bg-card p-8 text-center text-sm text-muted-foreground">Memuat laporan...</div>;

  const pager = (
    <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
      <span>Halaman {page} dari {pageCount}</span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </div>
  );

  if (items.length === 0) {
    return (
      <div className="overflow-hidden rounded-md border border-border bg-card">
        <div className="p-8 text-center text-sm text-muted-foreground">Tidak ada selisih penerimaan.</div>
        {page > 1 || pageCount > 1 ? pager : null}
      </div>
    );
  }

  const headers = ["PO", "Supplier", "RM", "Gudang", "Dipesan", "Diterima", "Selisih", "Nilai Selisih", "Penerimaan Terakhir"];

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            {headers.map((label) => (
              <TableHead key={label} className="border-r border-border/60 px-3 py-3 text-[9px]">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.po_item_slug}>
              <TableCell className="border-r border-border/60 px-3 py-3">
                <Link className="font-bold text-primary underline-offset-4 hover:underline" to="/purchase/po/$slug" params={{ slug: item.po_slug }}>
                  {item.po_number}
                </Link>
                <div className="text-[9px] text-muted-foreground">{new Date(item.po_date).toLocaleDateString("id-ID")}</div>
              </TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3">
                <span className="font-bold text-foreground">{item.supplier.name}</span>
                <div className="text-[9px] text-muted-foreground">{item.category}</div>
              </TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3">
                <span className="font-bold text-foreground">{item.rm.name}</span>
                <div className="text-[9px] text-muted-foreground">{item.rm.code ?? "-"}</div>
              </TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3 text-foreground">{item.destination_warehouse?.name ?? "-"}</TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3 text-right font-mono tabular-nums text-foreground">{qty.format(item.ordered_qty)} {item.rm.uom ?? ""}</TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3 text-right font-mono tabular-nums text-foreground">{qty.format(item.net_received_qty)}</TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3 text-right font-mono font-bold tabular-nums text-destructive">{qty.format(item.missing_qty)}</TableCell>
              <TableCell className="border-r border-border/60 px-3 py-3 text-right font-mono tabular-nums text-foreground">{money.format(item.missing_value_idr)}</TableCell>
              <TableCell className="whitespace-nowrap px-3 py-3 text-foreground">{new Date(item.last_receipt_date).toLocaleDateString("id-ID")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {pager}
    </div>
  );
}
