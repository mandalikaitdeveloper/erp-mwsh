import { createFileRoute, redirect, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { RecipePageSearchSchema, recipePeriod, resolveRecipePeriod } from "@/features/forecast/recipe/recipe-search";
import { materialQueries } from "@/features/forecast/recipe/materials/materials.queries";
import { RecipeMaterialDetail } from "@/features/forecast/recipe/materials/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/(application)/forecast/recipe/materials/$rm_slug")({
  validateSearch: search => RecipePageSearchSchema.parse(search),
  beforeLoad: ({ context, search, params }) => {
    requirePermission(context.store, PERMISSIONS.forecastRecipe.read);
    const period = resolveRecipePeriod(search, new Date());
    if (search.start_month === undefined || search.start_year === undefined || search.horizon === undefined || search.horizon !== period.horizon) {
      throw redirect({ to: "/forecast/recipe/materials/$rm_slug", params, search: { ...search, ...period }, replace: true });
    }
  },
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, params, deps }) => context.queryClient.ensureQueryData(materialQueries.detail(params.rm_slug, recipePeriod(deps.search))),
  pendingComponent: () => <p role="status">Memuat perhitungan material…</p>,
  errorComponent: MaterialError,
  component: MaterialPage,
});

function MaterialError({ error, reset }: ErrorComponentProps) {
  const search = Route.useSearch();
  const router = useRouter();
  return <div className="space-y-4"><p role="alert" className="text-destructive">{error instanceof ApiClientError && error.status === 404 ? "Material tidak ditemukan." : error instanceof ApiClientError && error.status === 403 ? "Anda tidak memiliki akses ke material ini." : "Gagal memuat perhitungan material."}</p><Button onClick={() => { void router.invalidate().then(reset); }}>Coba lagi</Button><Link to="/forecast/recipe" search={search} className="block text-primary">Kembali ke Resep</Link></div>;
}

function MaterialPage() {
  const params = Route.useParams();
  const search = Route.useSearch();
  return <RecipeMaterialDetail rmSlug={params.rm_slug} search={search} />;
}
