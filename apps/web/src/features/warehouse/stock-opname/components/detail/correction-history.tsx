import type { ResponseStockOpnameCorrectionDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatWib } from "@/lib/utils";

interface Props { rows: ResponseStockOpnameCorrectionDTO[]; total: number; page: number; onPageChange: (page: number) => void }
export function CorrectionHistory({ rows, total, page, onPageChange }: Props) {
    if (!total) return null;
    return <Card><CardHeader><CardTitle>Riwayat koreksi</CardTitle></CardHeader><CardContent>
        <Table><TableHeader><TableRow>{["SKU", "Nama", "Hitungan sebelum", "Hitungan baru", "Alasan", "Oleh", "Waktu"].map((label) => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{rows.map((row) => <TableRow key={row.id}><TableCell>{row.sku}</TableCell><TableCell>{row.name}</TableCell><TableCell>{formatQuantity(row.before_qty)}</TableCell><TableCell>{formatQuantity(row.corrected_qty)}</TableCell><TableCell>{row.reason}</TableCell><TableCell>{row.actor.name}</TableCell><TableCell>{formatWib(row.created_at)}</TableCell></TableRow>)}</TableBody></Table>
        <div className="flex justify-end gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Sebelumnya</Button><span>Halaman {page}</span><Button variant="outline" disabled={page * 25 >= total} onClick={() => onPageChange(page + 1)}>Berikutnya</Button></div>
    </CardContent></Card>;
}
