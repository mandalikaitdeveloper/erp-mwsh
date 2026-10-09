import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { ArrowRightLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableFooter, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { BomAmount, bomQuantity } from "../../components/bom-amount";

export function MaterialAllocations({ data }: { data: ResponseRecipeMaterialDTO }) {
  return <section className="min-w-0 space-y-3">
    <Card className="gap-0 overflow-hidden py-0 shadow-none">
      <CardHeader className="border-b border-border py-5">
        <div className="flex items-start gap-3">
          <ArrowRightLeft className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <div className="space-y-1"><CardTitle className="text-base">Alokasi material ke produk</CardTitle><p className="text-sm text-muted-foreground">Rincian jumlah penggunaan {data.material.barcode ?? data.material.name} per produk.</p></div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
          <TableHeader className="sticky top-0 bg-muted"><TableRow>
            <TableHead className="text-[9px]">Kode</TableHead><TableHead className="text-[9px]">Nama produk</TableHead>
            {data.totals.history.map(entry => <TableHead key={`history:${entry.year}-${entry.month}`} title="Pengeluaran aktual × BOM" className="text-right text-[9px] text-muted-foreground">{entry.month}/{entry.year}</TableHead>)}
            {data.totals.monthly.map(entry => <TableHead key={`forecast:${entry.year}-${entry.month}`} title="Kebutuhan material dari Forecast" className="text-right text-[9px] text-foreground">{entry.month}/{entry.year}</TableHead>)}
            <TableHead className="text-right text-[9px]">Safety × BOM</TableHead><TableHead className="text-right text-[9px]">SS Outlet × BOM</TableHead><TableHead className="text-right text-[9px]">Total Safety Stock</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.allocations.map(row => <TableRow key={row.fg_slug}>
            <TableCell className="text-xs font-bold text-muted-foreground">{row.fg_code}</TableCell><TableCell className="text-sm font-bold uppercase text-foreground">{row.fg_name}</TableCell>
            {data.totals.history.map(entry => <TableCell key={`history:${entry.year}-${entry.month}`} className="bg-muted/30 text-right text-muted-foreground"><BomAmount amount={row.history.find(month => month.month === entry.month && month.year === entry.year)?.amount} missingLabel="Belum ada pengeluaran" /></TableCell>)}
            {data.totals.monthly.map(entry => <TableCell key={`forecast:${entry.year}-${entry.month}`} className="text-right font-bold"><BomAmount amount={row.monthly.find(month => month.month === entry.month && month.year === entry.year)?.amount} /></TableCell>)}
            <TableCell className="bg-primary/5 text-right font-bold text-primary"><BomAmount amount={row.safety_stock} missingLabel="Belum ada Safety Stock" /></TableCell>
            <TableCell className="text-right"><BomAmount amount={row.safety_stock_outlet} missingLabel="Belum ada SS Outlet" /></TableCell>
            <TableCell className="bg-primary/5 text-right font-bold text-primary"><BomAmount amount={row.total_safety_stock} missingLabel="Belum ada Total Safety Stock" /></TableCell>
          </TableRow>)}</TableBody>
          <TableFooter><TableRow><TableCell colSpan={2} className="text-right text-xs font-bold uppercase">Total alokasi material</TableCell>
            {[...data.totals.history, ...data.totals.monthly].map((entry, index) => <TableCell key={`${entry.year}-${entry.month}`} className={`text-right font-bold tabular-nums ${index < data.totals.history.length ? "text-muted-foreground" : "text-foreground"}`}>{bomQuantity.format(entry.value)}{!entry.complete && <span className="block text-xs text-warning">Diketahui</span>}</TableCell>)}
            <TableCell className="bg-primary/10 text-right font-bold tabular-nums text-primary">{bomQuantity.format(data.totals.safety_stock.value)}{!data.totals.safety_stock.complete && <span className="block text-xs text-warning">Diketahui</span>}</TableCell>
            {(["safety_stock_outlet", "total_safety_stock"] as const).map(field => <TableCell key={field} className="text-right font-bold tabular-nums text-primary">{data.totals[field] ? <>{bomQuantity.format(data.totals[field].value)}{!data.totals[field].complete && <span className="block text-xs text-warning">Diketahui</span>}</> : "—"}</TableCell>)}
          </TableRow></TableFooter>
        </Table>
        {data.allocations.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Material belum digunakan oleh produk yang memenuhi syarat.</p>}
      </CardContent>
    </Card>
    <p className="text-right text-xs italic text-muted-foreground">Perhitungan berdasarkan Forecast untuk periode yang dipilih.</p>
  </section>;
}
