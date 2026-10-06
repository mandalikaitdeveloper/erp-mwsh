import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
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
  return <div className="flex min-w-0 w-full flex-col gap-5">
    {back}
    <header className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
      <div><h1 className="text-2xl font-bold tracking-tight">{data.material.name}</h1><p className="text-sm text-muted-foreground">{data.material.barcode ?? data.material.slug}</p></div>
      <p className="text-sm text-muted-foreground">Periode {data.period.start_month}/{data.period.start_year} · Horizon {data.period.horizon} bulan</p>
    </header>
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <MaterialSummary data={data} /><MaterialAllocations data={data} />
    </div>
  </div>;
}
