import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import type { ResponseStockOpnameCountsPreviewDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { differenceTone, ExtremeBadge, formatSignedDifference } from "./extreme-parts";

type PreviewRow = ResponseStockOpnameCountsPreviewDTO["valid"][number];

const rowCode = (row: PreviewRow): string => ("sku" in row ? row.sku : row.code);

/**
 * Every valid row of the count CSV (BR28). The search filters the view only; the caller still
 * saves every valid row (AC42). The system columns show only when the server sent them (BR10, BR31).
 */
export function StockOpnameUploadPreviewTable({ rows }: { rows: PreviewRow[] }) {
    const [search, setSearch] = useState("");
    const showResult = rows.some((row) => row.system_qty !== undefined);
    const codeLabel = rows.every((row) => "sku" in row) ? "SKU" : "Kode";

    const visible = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return rows;
        return rows.filter((row) => rowCode(row).toLowerCase().includes(needle) || (row.name ?? "").toLowerCase().includes(needle));
    }, [rows, search]);

    return (
        <div className="flex flex-col gap-2">
            <Input aria-label="Cari SKU atau nama" placeholder="Cari SKU atau nama" value={search} onChange={(event) => setSearch(event.target.value)} className="h-8 text-xs" />
            <div className="max-h-72 overflow-auto rounded-md border border-border">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-16">Baris</TableHead>
                            <TableHead className="w-36">{codeLabel}</TableHead>
                            <TableHead>Nama</TableHead>
                            <TableHead className="text-right">Dihitung</TableHead>
                            {showResult && <TableHead className="text-right">Sistem</TableHead>}
                            {showResult && <TableHead className="text-right">Selisih</TableHead>}
                            {showResult && <TableHead>Ekstrem</TableHead>}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {visible.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={showResult ? 7 : 4} className="py-6 text-center text-xs text-muted-foreground">
                                    Tidak ada baris yang cocok.
                                </TableCell>
                            </TableRow>
                        ) : (
                            visible.map((row, index) => (
                                <TableRow key={`${row.line ?? index}-${rowCode(row)}`}>
                                    <TableCell className="font-mono text-xs tabular-nums">{row.line ?? "—"}</TableCell>
                                    <TableCell className="font-mono text-xs font-bold">{rowCode(row)}</TableCell>
                                    <TableCell className="text-xs">{row.name ?? "—"}</TableCell>
                                    <TableCell className="text-right font-mono text-xs tabular-nums">{formatQuantity(row.counted_qty, 2)}</TableCell>
                                    {showResult && <TableCell className="text-right font-mono text-xs tabular-nums">{formatQuantity(row.system_qty, 2)}</TableCell>}
                                    {showResult && (
                                        <TableCell className={`text-right font-mono text-xs font-bold tabular-nums ${differenceTone(row.difference)}`}>
                                            {row.difference === undefined ? "—" : formatSignedDifference(row.difference)}
                                        </TableCell>
                                    )}
                                    {showResult && <TableCell>{row.is_extreme ? <ExtremeBadge /> : null}</TableCell>}
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
