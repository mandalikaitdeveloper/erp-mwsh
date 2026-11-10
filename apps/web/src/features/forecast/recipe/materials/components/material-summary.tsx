import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { AlertCircle, CheckCircle2, Database, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { bomQuantity } from "../../components/bom-amount";
import { bomSafetySummary } from "../../bom-safety-text";

function FormulaHint({ label, children }: { label: string; children: string }) {
  return <Tooltip>
    <TooltipTrigger asChild><button type="button" aria-label={`Rumus ${label}`} className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Info className="size-3.5" aria-hidden /></button></TooltipTrigger>
    <TooltipContent variant="light" className="p-3">{children}</TooltipContent>
  </Tooltip>;
}

export function MaterialSummary({ data }: { data: ResponseRecipeMaterialDTO }) {
  const sufficient = data.stock_gap >= 0;
  const status = !data.complete ? "Data Forecast belum lengkap" : sufficient ? "Stok mencukupi" : "Stok tidak cukup";
  const statusClass = !data.complete ? "border-warning/25 bg-warning/10 text-warning" : sufficient ? "border-success/25 bg-success/10 text-success" : "border-destructive/25 bg-destructive/10 text-destructive";
  const StatusIcon = data.complete && sufficient ? CheckCircle2 : AlertCircle;
  const progress = data.total_requirement > 0 ? Math.max(0, Math.min(100, data.stock / data.total_requirement * 100)) : 100;
  const price = data.commercial_access && data.commercial.price !== null && data.commercial.currency !== null
    ? new Intl.NumberFormat("id-ID", { style: "currency", currency: data.commercial.currency, maximumFractionDigits: 6 }).format(data.commercial.price)
    : "—";

  return <aside className="min-w-0 space-y-5">
    <Card className="gap-5 shadow-none">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Database className="size-5 text-primary" aria-hidden />Status persediaan</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3">
          <dl><div className="flex items-baseline justify-between gap-3"><dt className="text-sm text-muted-foreground">Stok tersedia</dt><dd className={cn("text-lg font-bold tabular-nums", data.stock < 0 ? "text-destructive" : "text-success")}>{bomQuantity.format(data.stock)}</dd></div></dl>
          {data.complete && <Progress value={progress} className="h-2" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Cakupan kebutuhan oleh stok" />}
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-md border border-border bg-card p-3">
            <dt className="mb-3 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">{data.complete ? "Total kebutuhan" : "Kebutuhan diketahui"}<FormulaHint label="total kebutuhan">{`Jumlah kebutuhan material seluruh produk selama horizon Forecast + Safety Stock (${bomSafetySummary(data.safety_source, data.safety_window_months)}), dalam satuan material.`}</FormulaHint></dt>
            <dd className="break-words text-xl font-bold tabular-nums text-foreground sm:text-2xl">{bomQuantity.format(data.total_requirement)}</dd>
          </div>
          <div className="min-w-0 rounded-md border border-border bg-card p-3">
            <dt className="mb-3 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">{data.complete ? "Stock gap" : "Stock gap sementara"}<FormulaHint label="stock gap">Stok tersedia − total kebutuhan material.</FormulaHint></dt>
            <dd className={cn("break-words text-xl font-bold tabular-nums sm:text-2xl", !data.complete ? "text-warning" : sufficient ? "text-success" : "text-destructive")}>{bomQuantity.format(data.stock_gap)}</dd>
          </div>
        </dl>
        <div className={cn("flex items-start gap-3 rounded-md border p-4", statusClass)}>
          <StatusIcon className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="space-y-1"><p role="status" className="text-base font-bold">{status}</p><p className="text-sm text-muted-foreground">{!data.complete ? "Total hanya mencakup kebutuhan yang diketahui. Kelengkapan Forecast dan Safety Stock diperlukan untuk menilai kecukupan stok." : sufficient ? "Persediaan cukup untuk mendukung kebutuhan produksi selama periode ini." : "Segera lakukan pengadaan untuk menghindari hambatan produksi."}</p></div>
        </div>
      </CardContent>
    </Card>
    <Card className="gap-4 shadow-none">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Info className="size-5 text-info" aria-hidden />Informasi material</CardTitle></CardHeader>
      <CardContent><dl className="divide-y divide-border text-sm">
        {data.commercial_access && <div className="flex flex-wrap justify-between gap-3 pb-4"><dt className="text-muted-foreground">Harga beli</dt><dd className="font-bold tabular-nums">{price}</dd></div>}
        <div className="flex flex-wrap justify-between gap-3 py-4 first:pt-0"><dt className="text-muted-foreground">Produk terdampak</dt><dd className="font-bold">{data.affected_fg_count} produk</dd></div>
        <div className="flex justify-between gap-3 pt-4"><dt className="text-muted-foreground">Satuan</dt><dd className="font-bold">{data.material.unit ?? "—"}</dd></div>
      </dl></CardContent>
    </Card>
  </aside>;
}
