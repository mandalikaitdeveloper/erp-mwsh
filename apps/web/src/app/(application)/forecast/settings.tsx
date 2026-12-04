import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { settingsQueries } from "@/features/forecast/settings/settings.queries";
import { ForecastSettingsPage } from "@/features/forecast/settings/components/settings-page";
import { ForecastSettingsSearchSchema } from "@/features/forecast/settings/use.settings";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/settings")({
    validateSearch: (search) => parseListSearch(ForecastSettingsSearchSchema, search),
    loader: ({ context }) => context.queryClient.ensureQueryData(settingsQueries.global()),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastSettingsPage,
});
