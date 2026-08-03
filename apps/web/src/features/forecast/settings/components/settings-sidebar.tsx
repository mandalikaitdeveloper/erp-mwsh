import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { Settings, Layers, TrendingUp, History } from "lucide-react";
import type { ForecastSettingsSection } from "@/features/forecast/settings/use.settings";

export type { ForecastSettingsSection as SettingsSection };

interface SettingsSidebarProps {
    section: ForecastSettingsSection;
    onSectionChange: (section: ForecastSettingsSection) => void;
}

const SECTIONS: { key: ForecastSettingsSection; label: string; icon: React.ReactNode }[] = [
    { key: "global", label: "Global & Engine", icon: <Settings className="size-4" /> },
    { key: "groups", label: "FG Grouping", icon: <Layers className="size-4" /> },
    { key: "growth", label: "Growth Bulanan", icon: <TrendingUp className="size-4" /> },
    { key: "history", label: "Audit History", icon: <History className="size-4" /> },
];

export function SettingsSidebar({ section, onSectionChange }: SettingsSidebarProps) {
    const { has } = usePermissions();

    if (!has(PERMISSIONS.forecast.read)) {
        return null;
    }

    return (
        <nav className="flex w-full flex-col gap-1 lg:w-56">
            {SECTIONS.map((s) => (
                <button
                    key={s.key}
                    type="button"
                    onClick={() => onSectionChange(s.key)}
                    className={cn(
                        "flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors",
                        section === s.key
                            ? "bg-sidebar-accent/15 text-sidebar-accent shadow-[inset_2px_0_0_var(--sidebar-accent)]"
                            : "text-sidebar-foreground/65 hover:bg-sidebar-foreground/[0.04]",
                    )}
                >
                    {s.icon}
                    {s.label}
                </button>
            ))}
        </nav>
    );
}