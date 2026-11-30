import { Link, useSearch } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { ApiClientError } from "@/lib/api";
import { RecipePageSearchSchema, recipePeriod } from "../recipe-search";
import { useRecipeComponentDetail } from "../use.recipe";
import { ComponentAllocations } from "./component-allocations";
import { ComponentSummary } from "./component-summary";

const BACK_LABEL = "Kembali ke Resep";

// The list keeps the period; its other URL keys take their defaults (the route schema parses them).
function BackLink({ period }: { period: ReturnType<typeof recipePeriod> }) {
  return (
    <Link
      to="/production/recipe"
      search={() => RecipePageSearchSchema.parse(period)}
      className="w-fit text-sm font-semibold text-primary hover:underline"
    >
      {BACK_LABEL}
    </Link>
  );
}

/** The component detail page of the recipe screen: one component and the FG items that use it (ui.md, Component detail). */
export function ComponentDetail({ itemId }: { itemId: string }) {
  usePageTitle("Resep (BOM)");
  const search = RecipePageSearchSchema.parse(useSearch({ strict: false }));
  const period = recipePeriod(search, new Date());
  const query = useRecipeComponentDetail(itemId, {
    start_month: period.start_month,
    start_year: period.start_year,
    horizon: period.horizon,
  });
  const detail = query.data;

  if (query.isLoading) {
    return (
      <div className="flex w-full min-w-0 flex-col gap-5">
        <BackLink period={period} />
        <p className="text-sm text-muted-foreground">Memuat perhitungan material…</p>
      </div>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiClientError && query.error.status === 404;
    return (
      <div className="flex w-full min-w-0 flex-col gap-5">
        <BackLink period={period} />
        {notFound
          ? <p className="text-sm text-muted-foreground">Material tidak ditemukan.</p>
          : (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted-foreground">Perhitungan material tidak dapat dimuat.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba lagi</Button>
            </div>
          )}
      </div>
    );
  }

  if (!detail) return null;

  // BR28: the "<kategori> · <supplier>" line shows only with commercial access.
  const commercialLine = detail.commercial_access && detail.commercial
    ? `${detail.commercial.category ?? "—"} · ${detail.commercial.supplier_name ?? "—"}`
    : null;

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <BackLink period={period} />
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{detail.component.name}</h1>
          <StatusPill className="border-border bg-card font-mono font-bold text-muted-foreground">{detail.component.sku}</StatusPill>
        </div>
        {commercialLine && <p className="text-sm text-muted-foreground">{commercialLine}</p>}
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <StatusPill className="border-border bg-card">{`Horizon display: ${detail.period.horizon} bulan`}</StatusPill>
          <StatusPill className="border-border bg-card">{`Periode ${detail.period.start_month}/${detail.period.start_year}`}</StatusPill>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
        <ComponentSummary detail={detail} />
        <ComponentAllocations detail={detail} />
      </div>
    </div>
  );
}
