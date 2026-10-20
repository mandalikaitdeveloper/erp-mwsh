import { useState } from "react";
import { Search, Loader2, Eye, AlertCircle } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    Table,
    TableHeader,
    TableBody,
    TableHead,
    TableRow,
    TableCell,
} from "@/components/ui/table";
import { useDebounce } from "@/shared/hooks";
import { useRejectFGQuery } from "../use.reject";
import type { ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { formatNumber } from "@/lib/utils";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSelectReject: (slug: string) => void;
}

export function FGRejectHistoryDialog({ open, onOpenChange, onSelectReject }: Props) {
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState("");
    const debouncedSearch = useDebounce(searchInput, 400);

    const { data, meta, isLoading, isError, refetch } = useRejectFGQuery({
        page,
        take: 10,
        search: debouncedSearch || undefined,
        sortBy: "created_at",
        sortOrder: "desc",
    });

    const totalPages = meta ? Math.ceil((meta.total ?? 0) / 10) : 1;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        Riwayat Dokumen Reject FG
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Daftar dokumen reject stok finish good yang pernah dicatat.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex items-center gap-2 py-2">
                    <div className="relative flex-1">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Cari nomor dokumen / kode / nama produk..."
                            value={searchInput}
                            onChange={(e) => {
                                setSearchInput(e.target.value);
                                setPage(1);
                            }}
                            className="pl-9 h-9 text-xs"
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-auto rounded-md border border-border min-h-[300px]">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-2">
                            <Loader2 className="h-6 w-6 animate-spin text-primary" />
                            <span className="text-xs text-muted-foreground">Memuat riwayat reject...</span>
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center justify-center py-16 gap-3 text-center p-4">
                            <AlertCircle className="h-6 w-6 text-destructive" />
                            <p className="text-xs text-destructive font-medium">
                                Gagal memuat riwayat dokumen reject.
                            </p>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void refetch()}
                                className="font-bold text-xs"
                            >
                                Coba Lagi
                            </Button>
                        </div>
                    ) : !data || data.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-center text-xs text-muted-foreground">
                            Tidak ada dokumen reject yang ditemukan.
                        </div>
                    ) : (
                        <Table>
                            <TableHeader className="sticky top-0 bg-muted z-10">
                                <TableRow>
                                    <TableHead className="w-[140px]">No. Dokumen</TableHead>
                                    <TableHead>Finish Good</TableHead>
                                    <TableHead>Lokasi</TableHead>
                                    <TableHead className="text-right">Qty</TableHead>
                                    <TableHead className="text-center">Status</TableHead>
                                    <TableHead>Tanggal</TableHead>
                                    <TableHead className="text-right">Aksi</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {data.map((item: ResponseRejectFGDTO) => (
                                    <TableRow
                                        key={item.slug}
                                        className="cursor-pointer hover:bg-muted/50"
                                        onClick={() => onSelectReject(item.slug)}
                                    >
                                        <TableCell className="font-mono text-xs font-bold text-foreground">
                                            {item.document_number}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex flex-col">
                                                <span className="text-xs font-medium text-foreground">
                                                    {item.fg.name}
                                                </span>
                                                <span className="text-[10px] text-muted-foreground font-mono">
                                                    {item.fg.code}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">
                                            {item.location.name} ({item.location.type})
                                        </TableCell>
                                        <TableCell className="text-right font-mono text-xs font-bold text-foreground">
                                            {formatNumber(item.qty)}
                                        </TableCell>
                                        <TableCell className="text-center">
                                            <Badge
                                                variant={item.status === "POSTED" ? "outline" : "secondary"}
                                                className="text-[10px] uppercase font-bold"
                                            >
                                                {item.status}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                            {item.occurred_on}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                variant="ghost"
                                                size="xs"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onSelectReject(item.slug);
                                                }}
                                                className="h-7 px-2"
                                            >
                                                <Eye className="h-3.5 w-3.5 mr-1" />
                                                Detail
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>

                <DialogFooter className="flex items-center justify-between sm:justify-between pt-2 border-t">
                    <div className="text-xs text-muted-foreground">
                        Halaman {page} dari {totalPages || 1} ({meta?.total ?? 0} total)
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                            Sebelumnya
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={page >= totalPages}
                            onClick={() => setPage((p) => p + 1)}
                        >
                            Selanjutnya
                        </Button>
                        <Button
                            variant="default"
                            size="sm"
                            onClick={() => onOpenChange(false)}
                        >
                            Tutup
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
