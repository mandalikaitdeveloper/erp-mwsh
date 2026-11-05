import { useCallback, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import {
  resolveSettingsSection,
  useSettingsSearch,
  useGlobalSettings,
  type ForecastSettingsSection,
} from "@/features/forecast/settings/use.settings";
import { SettingsSidebar, SECTIONS } from "./settings-sidebar";
import { GlobalSettingsPanel } from "./global-settings-panel";
import { GroupWorkspace } from "./group-workspace";
import { PercentageGrid } from "./percentage-grid";
import { HistoryPanel } from "./history-panel";
import { AnchorGroupSection } from "./anchor-group-section";
import { BufferSection } from "./buffer-section";

export function ForecastSettingsPage() {
    usePageTitle("Pengaturan Forecast");
    const search = useSettingsSearch();
    const section = resolveSettingsSection(search.section);
    const navigate = useNavigate({ from: "/forecast/settings" });
    // Baseline comes straight from the persisted setting (not from the
    // "global" panel mounting) so deep-linking/refreshing on any section
    // shows the right sidebar even before the user visits Global & Engine.
    const { data: setting } = useGlobalSettings();
    const [engineOverride, setEngineOverride] = useState<"MODEL" | "PERCENTAGE" | null>(null);
    const engine = engineOverride ?? setting?.forecast_method ?? "MODEL";
    // The RM buffer applies only while FG Forecast is inactive (buffer/apply.md BA1),
    // so its section is hidden otherwise and a deep link falls back to Global & Engine.
    const bufferVisible = setting?.fg_forecast_active === false;
    const activeSection = section === "buffer" && !bufferVisible ? "global" : section;

    const onSectionChange = useCallback(
        (next: ForecastSettingsSection) => {
            navigate({ search: (prev) => ({ ...prev, section: next }) });
        },
        [navigate],
    );

    const visibleSections = engine === "MODEL"
        ? {
            sidebar: SECTIONS.filter(s => s.key !== "groups" && s.key !== "growth"),
            content: (key: ForecastSettingsSection) =>
                key === "global" ? <GlobalSettingsPanel onEngineChange={setEngineOverride} /> :
                key === "anchor" ? <AnchorGroupSection /> :
                key === "buffer" ? <BufferSection /> :
                key === "history" ? <HistoryPanel /> :
                null,
          }
        : {
            sidebar: SECTIONS,
            content: (key: ForecastSettingsSection) =>
                key === "global" ? <GlobalSettingsPanel onEngineChange={setEngineOverride} /> :
                key === "groups" ? <GroupWorkspace /> :
                key === "growth" ? <PercentageGrid /> :
                key === "anchor" ? <AnchorGroupSection /> :
                key === "buffer" ? <BufferSection /> :
                key === "history" ? <HistoryPanel /> :
                null,
          };

    return (
        <div className="flex w-full min-h-0 flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Pengaturan Forecast
                </h1>
                <p className="text-sm font-medium text-muted-foreground">
                    Konfigurasi engine, grouping FG, growth bulanan, dan audit history.
                </p>
            </div>

            <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
                <SettingsSidebar
                    section={activeSection}
                    onSectionChange={onSectionChange}
                    visibleSections={visibleSections.sidebar.filter(s => bufferVisible || s.key !== "buffer")}
                />
                <div className="min-w-0 flex-1">
                    {visibleSections.content(activeSection)}
                </div>
            </div>
        </div>
    );
}
