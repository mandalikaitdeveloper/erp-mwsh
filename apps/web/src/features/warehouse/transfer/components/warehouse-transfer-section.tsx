import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRightLeft } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusPill } from "@/components/ui/status-pill";
import { formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { useTransferList } from "../use.transfer";
import { transferEntityLabels, transferStatusLabels } from "../transfer.labels";

const TAKE = 10;

export function WarehouseTransferSection({ warehouse }: { warehouse: ResponseWarehouseDTO }) {
  if (warehouse.stock_role !== "STANDARD" || warehouse.deleted_at) return null;
  return (
    <Can perm={PERMISSIONS.warehouse.transferRead}>
      <TransferSection warehouse={warehouse} />
    </Can>
  );
}

function TransferSection({ warehouse }: { warehouse: ResponseWarehouseDTO }) {
  const [direction, setDirection] = useState<"outgoing" | "incoming">("outgoing");
  const [page, setPage] = useState(1);
  const outgoing = useTransferList({ source_warehouse: warehouse.slug, page, take: TAKE, sortBy: "created_at", sortOrder: "desc" });
  const incoming = useTransferList({ destination_warehouse: warehouse.slug, page, take: TAKE, sortBy: "created_at", sortOrder: "desc" });
  const result = direction === "outgoing" ? outgoing : incoming;
  const data = result.data;
  const total = data?.total ?? 0;

  return (
    <Card className="rounded-md border-border shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 p-4 md:p-6">
        <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-foreground">
          <ArrowRightLeft className="h-4 w-4 text-muted-foreground" /> Transfer Stok
        </h2>
        <Can perm={PERMISSIONS.warehouse.transferWrite}>
          <Button asChild size="sm"><Link to="/warehouse/transfer/new" search={{ source: warehouse.slug }}>Buat Transfer Stok</Link></Button>
        </Can>
      </CardHeader>
      <CardContent className="space-y-4 p-4 md:p-6">
        <div className="flex gap-2 border-b border-border" role="tablist" aria-label="Arah transfer">
          <Button type="button" role="tab" variant="ghost" aria-selected={direction === "outgoing"} className="h-auto rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-bold aria-selected:border-primary aria-selected:text-primary" onClick={() => { setDirection("outgoing"); setPage(1); }}>
            Keluar ({outgoing.data?.total ?? 0})
          </Button>
          <Button type="button" role="tab" variant="ghost" aria-selected={direction === "incoming"} className="h-auto rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-bold aria-selected:border-primary aria-selected:text-primary" onClick={() => { setDirection("incoming"); setPage(1); }}>
            Masuk ({incoming.data?.total ?? 0})
          </Button>
        </div>
        {result.isPending ? <p className="text-xs text-muted-foreground">Memuat transfer...</p> : result.isError ? (
          <p role="alert" className="text-xs text-destructive">Gagal memuat transfer. Coba lagi.</p>
        ) : total === 0 ? (
          <p className="text-xs text-muted-foreground">{direction === "outgoing" ? "Belum ada transfer keluar dari gudang ini." : "Belum ada transfer masuk ke gudang ini."}</p>
        ) : (
          <>
            <Table>
              <TableHeader><TableRow><TableHead>Nomor</TableHead><TableHead>Jenis</TableHead><TableHead>Gudang Lawan</TableHead><TableHead>Status</TableHead><TableHead>Tanggal</TableHead></TableRow></TableHeader>
              <TableBody>{data?.items.map((transfer) => (
                <TableRow key={transfer.slug}>
                  <TableCell><Link className="font-bold text-primary hover:underline" to="/warehouse/transfer/$slug" params={{ slug: transfer.slug }}>{transfer.document_number}</Link></TableCell>
                  <TableCell>{transferEntityLabels[transfer.entity_type]}</TableCell>
                  <TableCell>{direction === "outgoing" ? transfer.destination_warehouse.name : transfer.source_warehouse.name}</TableCell>
                  <TableCell><StatusPill>{transferStatusLabels[transfer.status]}</StatusPill></TableCell>
                  <TableCell>{formatWib(transfer.created_at)}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
            {total > TAKE && <div className="flex items-center justify-end gap-2 text-xs">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Sebelumnya</Button>
              <span>Halaman {page} dari {Math.ceil(total / TAKE)}</span>
              <Button variant="outline" size="sm" disabled={page >= Math.ceil(total / TAKE)} onClick={() => setPage((current) => current + 1)}>Berikutnya</Button>
            </div>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
