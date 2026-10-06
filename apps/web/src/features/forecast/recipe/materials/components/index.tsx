import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, Tag } from "lucide-react";
import type { RecipePageSearch } from "../../recipe-search";
import { recipePeriod } from "../../recipe-search";
import { useRecipeMaterial } from "../use.materials";
import { MaterialSummary } from "./material-summary";
import { MaterialAllocations } from "./material-allocations";
import { Button } from "@/components/ui/button";

export function RecipeMaterialDetail({ rmSlug, search }: { rmSlug: string; search: RecipePageSearch }) {
  const query = useRecipeMaterial(rmSlug, recipePeriod(search));
  const back = <Link to="/forecast/recipe" search={search} className="inline-flex items-center gap-2 text-sm font-bold text-primary"><ArrowLeft className="size-4" aria-hidden />Kembali ke Resep</Link>;
  if (query.isPending) return <div className="space-y-4">{back}<p role="status">Memuat perhitungan material…</p></div>;
  if (query.isError) return <div className="space-y-4">{back}<p role="alert" className="text-destructive">Gagal memuat perhitungan material.</p><Button onClick={() => { void query.refetch(); }}>Coba lagi</Button></div>;
  const data = query.data;
  const end = new Date(Date.UTC(data.period.start_year, data.period.start_month - 1 + data.period.horizon - 1, 1));
  return <div className="flex min-w-0 w-full flex-col gap-5">
    <header className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Button asChild variant="outline" size="icon" className="mt-1 shrink-0 rounded-full"><Link to="/forecast/recipe" search={search} aria-label="Kembali ke Resep"><ArrowLeft className="size-4" aria-hidden /></Link></Button>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2"><h1 className="break-words text-2xl font-bold tracking-tight uppercase">{data.material.name}</h1><span className="max-w-full break-all rounded-full border border-border bg-secondary px-3 py-1 text-xs font-bold tabular-nums">{data.material.barcode ?? data.material.slug}</span></div>
          {data.commercial_access && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Tag className="size-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{[data.commercial.category, data.commercial.supplier].filter(Boolean).join(" • ") || "Informasi supplier belum tersedia"}</span>{data.commercial.source && <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary">{data.commercial.source === "LOCAL" ? "Lokal" : data.commercial.source === "IMPORT" ? "Impor" : data.commercial.source}</span>}</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
        <span className="inline-flex h-9 items-center rounded-md border border-border bg-card px-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Horizon display: {data.period.horizon} bulan</span>
        <span className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-muted px-3 text-xs font-bold tabular-nums"><CalendarDays className="size-4 text-muted-foreground" aria-hidden />{data.period.start_month}/{data.period.start_year} – {end.getUTCMonth() + 1}/{end.getUTCFullYear()}</span>
      </div>
    </header>
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(22rem,1fr)_minmax(0,2fr)]">
      <MaterialSummary data={data} /><MaterialAllocations data={data} />
    </div>
  </div>;
}
