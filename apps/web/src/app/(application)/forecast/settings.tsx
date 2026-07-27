import { createFileRoute } from "@tanstack/react-router";
import { forecastQueries } from "@/features/forecast/forecast.queries";
import { ForecastSettingsPage } from "@/features/forecast/components/settings-page";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/settings")({
    loader: ({ context }) => context.queryClient.ensureQueryData(forecastQueries.setting()),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.settingsManage),
    component: ForecastSettingsPage,
});
