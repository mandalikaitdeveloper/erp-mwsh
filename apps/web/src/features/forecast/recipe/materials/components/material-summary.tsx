import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { bomQuantity } from "../../components/bom-amount";
import { Progress } from "@/components/ui/progress";

export function MaterialSummary({ data }: { data: ResponseRecipeMaterialDTO }) {
  const status = !data.complete ? "Data Forecast belum lengkap" : data.stock_gap < 0 ? "Stok tidak cukup" : "Stok mencukupi";
  const statusClass = !data.complete ? "border-warning/25 bg-warning/10 text-warning" : data.stock_gap < 0 ? "border-destructive/25 bg-destructive/10 text-destructive" : "border-success/25 bg-success/10 text-success";
  const progress = data.total_requirement > 0 ? Math.max(0, Math.min(100, data.stock / data.total_requirement * 100)) : 100;
  return <div className="min-w-0 space-y-4">
    <Card className="shadow-none">
      <CardHeader><CardTitle>Status persediaan</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <dl className="space-y-4">
          {[["Stok tersedia", data.stock], [data.complete ? "Total kebutuhan" : "Kebutuhan diketahui", data.total_requirement], [data.complete ? "Stock gap" : "Stock gap sementara", data.stock_gap]].map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-bold tabular-nums">{typeof value === "number" ? bomQuantity.format(value) : value}</dd></div>)}
        </dl>
        {data.complete && <Progress value={progress} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Cakupan kebutuhan oleh stok" />}
        <p role="status" className={`rounded-md border p-3 text-sm font-bold ${statusClass}`}>{status}</p>
        {!data.complete && <p className="text-xs text-muted-foreground">Total hanya mencakup kebutuhan yang diketahui. Kelengkapan Forecast diperlukan untuk menilai kecukupan stok.</p>}
      </CardContent>
    </Card>
    <Card className="shadow-none">
      <CardHeader><CardTitle>Informasi material</CardTitle></CardHeader>
      <CardContent><dl className="space-y-3 text-sm">
        <div className="flex justify-between gap-3"><dt>Satuan</dt><dd>{data.material.unit ?? "—"}</dd></div>
        <div className="flex justify-between gap-3"><dt>Produk terdampak</dt><dd>{data.affected_fg_count} produk</dd></div>
        {data.commercial_access && <>
          <div className="flex justify-between gap-3"><dt>Supplier</dt><dd className="text-right">{data.commercial.supplier ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt>Kategori</dt><dd>{data.commercial.category ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt>Sumber</dt><dd>{data.commercial.source ?? "—"}</dd></div>
          <div className="flex justify-between gap-3"><dt>Harga beli</dt><dd>{data.commercial.price === null ? "—" : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 6 }).format(data.commercial.price)}</dd></div>
        </>}
      </dl></CardContent>
    </Card>
  </div>;
}
