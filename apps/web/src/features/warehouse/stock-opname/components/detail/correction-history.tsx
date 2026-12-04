import type { ResponseStockOpnameCorrectionDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";

const COLUMNS: { label: string; numeric?: boolean }[] = [
    { label: "SKU" },
    { label: "Nama" },
    { label: "Hitungan sebelum", numeric: true },
    { label: "Hitungan baru", numeric: true },
    { label: "Alasan" },
    { label: "Oleh" },
    { label: "Waktu" },
];

interface Props {
    rows: ResponseStockOpnameCorrectionDTO[];
    total: number;
    page: number;
    onPageChange: (page: number) => void;
    isLoading?: boolean;
}
export function CorrectionHistory({ rows, total, page, onPageChange, isLoading = false }: Props) {
    if (!total && !isLoading) return null;
    return (
        <Card>
            <CardHeader>
                <CardTitle>Riwayat koreksi</CardTitle>
            </CardHeader>
            <CardContent>
                {isLoading ? (
                    <div role="status" aria-label="Memuat riwayat koreksi" className="flex flex-col gap-2">
                        <Skeleton className="h-6 w-full" />
                        <Skeleton className="h-6 w-full" />
                    </div>
                ) : (
                    <>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    {COLUMNS.map((column) => (
                                        <TableHead key={column.label} className={column.numeric ? "text-right" : undefined}>
                                            {column.label}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <TableRow key={row.id}>
                                        <TableCell>{row.sku}</TableCell>
                                        <TableCell>{row.name}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatQuantity(row.before_qty)}</TableCell>
                                        <TableCell className="text-right tabular-nums">{formatQuantity(row.corrected_qty)}</TableCell>
                                        <TableCell>{row.reason}</TableCell>
                                        <TableCell>{row.actor.name}</TableCell>
                                        <TableCell>{formatWib(row.created_at)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        <div className="flex justify-end gap-2">
                            <Button variant="outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                                Sebelumnya
                            </Button>
                            <span>Halaman {page}</span>
                            <Button variant="outline" disabled={page * 25 >= total} onClick={() => onPageChange(page + 1)}>
                                Berikutnya
                            </Button>
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
