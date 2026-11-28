import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Can } from "@/components/auth/can";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusPill } from "@/components/ui/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { formatWib } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { useTransferList } from "../use.transfer";
import { transferEntityLabels, transferStatusClasses, transferStatusLabels } from "../transfer.labels";

const TAKE = 10;

type Direction = "outgoing" | "incoming";

interface WarehouseTransferSectionProps { warehouse: ResponseWarehouseDTO }

export function WarehouseTransferSection({ warehouse }: WarehouseTransferSectionProps) {
  if (warehouse.stock_role !== "STANDARD" || warehouse.deleted_at) return null;
  return (
    <Can perm={PERMISSIONS.warehouse.transferRead}>
      <TransferSection key={warehouse.slug} warehouse={warehouse} />
    </Can>
  );
}

function TransferSection({ warehouse }: WarehouseTransferSectionProps) {
  const [direction, setDirection] = useState<Direction>("outgoing");
  const [outgoingPage, setOutgoingPage] = useState(1);
  const [incomingPage, setIncomingPage] = useState(1);
  const page = direction === "outgoing" ? outgoingPage : incomingPage;
  const outgoing = useTransferList({ source_warehouse: warehouse.slug, page: outgoingPage, take: TAKE, sortBy: "created_at", sortOrder: "desc" });
  const incoming = useTransferList({ destination_warehouse: warehouse.slug, page: incomingPage, take: TAKE, sortBy: "created_at", sortOrder: "desc" });
  const result = direction === "outgoing" ? outgoing : incoming;
  const data = result.data;
  const total = data?.total ?? 0;

  return (
    // The page tab "Transfer Stok" names this section, so the card repeats no title (floorplans.md → Object page).
    <Card className="gap-0 rounded-md border-border py-0 shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border p-4 md:p-6">
        <Tabs value={direction} onValueChange={(value) => { const next = value as Direction; setDirection(next); if (next === "outgoing") setOutgoingPage(1); else setIncomingPage(1); }}>
          <TabsList aria-label="Arah transfer">
            <TabsTrigger value="outgoing">Keluar ({outgoing.data?.total ?? 0})</TabsTrigger>
            <TabsTrigger value="incoming">Masuk ({incoming.data?.total ?? 0})</TabsTrigger>
          </TabsList>
        </Tabs>
        <Can perm={PERMISSIONS.warehouse.transferWrite}>
          <Button asChild size="sm"><Link to="/warehouse/transfer/new" search={{ source: warehouse.slug }}><Plus aria-hidden="true" /> Buat Transfer Stok</Link></Button>
        </Can>
      </CardHeader>
      <CardContent className="space-y-4 p-4 md:p-6">
        {result.isPending ? <div aria-label="Memuat transfer" className="space-y-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div> : result.isError ? (
          <Alert variant="destructive" className="flex flex-col items-start gap-3"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" size="sm" onClick={() => void result.refetch()}>Coba Lagi</Button></Alert>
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
                  <TableCell><StatusPill className={transferStatusClasses[transfer.status]}>{transferStatusLabels[transfer.status]}</StatusPill></TableCell>
                  <TableCell>{formatWib(transfer.created_at)}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
            {total > TAKE && <div className="flex items-center justify-end gap-2 text-xs">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => direction === "outgoing" ? setOutgoingPage((current) => current - 1) : setIncomingPage((current) => current - 1)}>Sebelumnya</Button>
              <span>Halaman {page} dari {Math.ceil(total / TAKE)}</span>
              <Button variant="outline" size="sm" disabled={page >= Math.ceil(total / TAKE)} onClick={() => direction === "outgoing" ? setOutgoingPage((current) => current + 1) : setIncomingPage((current) => current + 1)}>Berikutnya</Button>
            </div>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
