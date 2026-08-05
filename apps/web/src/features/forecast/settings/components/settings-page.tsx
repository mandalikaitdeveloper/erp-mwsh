import { useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import {
    resolveSettingsSection,
    useSettingsSearch,
    type ForecastSettingsSection,
} from "@/features/forecast/settings/use.settings";
import { SettingsSidebar } from "./settings-sidebar";
import { GlobalSettingsPanel } from "./global-settings-panel";
import { GroupWorkspace } from "./group-workspace";
import { PercentageGrid } from "./percentage-grid";
import { HistoryPanel } from "./history-panel";

export function ForecastSettingsPage() {
    usePageTitle("Pengaturan Forecast");
    const search = useSettingsSearch();
    const section = resolveSettingsSection(search.section);
    const navigate = useNavigate({ from: "/forecast/settings" });

    const onSectionChange = useCallback(
        (next: ForecastSettingsSection) => {
            navigate({ search: (prev) => ({ ...prev, section: next }) });
        },
        [navigate],
    );

    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Pengaturan Forecast
                </h1>
                <p className="text-sm font-medium text-muted-foreground">
                    Konfigurasi engine, grouping FG, growth bulanan, dan audit history.
                </p>
            </div>

            <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
                <SettingsSidebar section={section} onSectionChange={onSectionChange} />
                <div className="min-w-0 flex-1">
                    {section === "global" && <GlobalSettingsPanel />}
                    {section === "groups" && <GroupWorkspace />}
                    {section === "growth" && <PercentageGrid />}
                    {section === "history" && <HistoryPanel />}
                </div>
            </div>
        </div>
    );
}
