import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { BomAmount, bomQuantity } from "../../components/bom-amount";

export function MaterialAllocations({ data }: { data: ResponseRecipeMaterialDTO }) {
  return <section className="min-w-0 rounded-md border border-border bg-card p-4">
    <h2 className="text-lg font-bold">Alokasi material ke produk</h2>
    <p className="mb-4 text-sm text-muted-foreground">Penggunaan {data.material.name} per produk. Total berasal dari perhitungan Forecast.</p>
    <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
      <TableHeader className="sticky top-0"><TableRow>
        <TableHead>Kode FG</TableHead><TableHead>Nama produk</TableHead>
        {data.totals.history.map(entry => <TableHead key={`history:${entry.year}-${entry.month}`}>Pengeluaran {entry.month}/{entry.year}</TableHead>)}
        {data.totals.monthly.map(entry => <TableHead key={`forecast:${entry.year}-${entry.month}`}>Kebutuhan {entry.month}/{entry.year}</TableHead>)}
        <TableHead>Safety × BOM</TableHead>
      </TableRow></TableHeader>
      <TableBody>{data.allocations.map(row => <TableRow key={row.fg_slug}>
        <TableCell>{row.fg_code}</TableCell><TableCell className="font-bold">{row.fg_name}</TableCell>
        {data.totals.history.map(entry => <TableCell key={`history:${entry.year}-${entry.month}`}><BomAmount amount={row.history.find(month => month.month === entry.month && month.year === entry.year)?.amount} missingLabel="Belum ada pengeluaran" /></TableCell>)}
        {data.totals.monthly.map(entry => <TableCell key={`forecast:${entry.year}-${entry.month}`}><BomAmount amount={row.monthly.find(month => month.month === entry.month && month.year === entry.year)?.amount} /></TableCell>)}
        <TableCell><BomAmount amount={row.safety_stock} missingLabel="Belum ada Safety Stock" /></TableCell>
      </TableRow>)}</TableBody>
      <TableFooter><TableRow><TableCell colSpan={2}>Total alokasi material</TableCell>
        {[...data.totals.history, ...data.totals.monthly].map((entry, index) => <TableCell key={index} className="tabular-nums">{bomQuantity.format(entry.value)}{!entry.complete && <span className="block text-xs text-warning">Diketahui</span>}</TableCell>)}
        <TableCell className="tabular-nums">{bomQuantity.format(data.totals.safety_stock.value)}{!data.totals.safety_stock.complete && <span className="block text-xs text-warning">Diketahui</span>}</TableCell>
      </TableRow></TableFooter>
    </Table>
    {data.allocations.length === 0 && <p className="py-4 text-sm text-muted-foreground">Material belum digunakan oleh produk yang memenuhi syarat.</p>}
  </section>;
}
