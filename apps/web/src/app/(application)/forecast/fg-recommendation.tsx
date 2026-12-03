import { createFileRoute } from "@tanstack/react-router";
import { PERMISSIONS } from "@/shared/permissions";
import { requirePermission } from "@/features/auth/require-permission";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { parseFgRecommendationSearch } from "@/features/forecast/fg-recommendation/fg-recommendation-search";
import { fgRecommendationQueries } from "@/features/forecast/fg-recommendation/fg-recommendation.queries";
import { FgRecommendationPage } from "@/features/forecast/fg-recommendation/components";

export const Route = createFileRoute("/(application)/forecast/fg-recommendation")({
  validateSearch: (search) => parseFgRecommendationSearch(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ context, deps }) => context.queryClient.query({ ...fgRecommendationQueries.list(deps.search), staleTime: "static" }),
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.fgRecommendationRead),
  pendingComponent: () => <TableSkeleton />,
  component: FgRecommendationPage,
});
