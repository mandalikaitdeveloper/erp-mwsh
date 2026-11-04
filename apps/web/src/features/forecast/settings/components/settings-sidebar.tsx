import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Settings, Layers, TrendingUp, History, Anchor, ShieldPlus } from "lucide-react";
import type { ForecastSettingsSection } from "@/features/forecast/settings/use.settings";

interface SettingsSidebarProps {
    section: ForecastSettingsSection;
    onSectionChange: (section: ForecastSettingsSection) => void;
    visibleSections?: { key: ForecastSettingsSection; label: string; icon: React.ReactNode }[];
}

export const SECTIONS: { key: ForecastSettingsSection; label: string; icon: React.ReactNode }[] = [
    { key: "global", label: "Global & Engine", icon: <Settings className="size-4" /> },
    { key: "groups", label: "FG Grouping", icon: <Layers className="size-4" /> },
    { key: "growth", label: "Growth Bulanan", icon: <TrendingUp className="size-4" /> },
    { key: "anchor", label: "Grup Anchor", icon: <Anchor className="size-4" /> },
    { key: "buffer", label: "Buffer RM", icon: <ShieldPlus className="size-4" /> },
    { key: "history", label: "Audit History", icon: <History className="size-4" /> },
];

export function SettingsSidebar({ section, onSectionChange, visibleSections }: SettingsSidebarProps) {
    const { has } = usePermissions();

    if (!has(PERMISSIONS.forecast.read)) {
        return null;
    }

    const items = visibleSections ?? SECTIONS;

    return (
        <Card className="w-full shrink-0 rounded-md border-border shadow-none lg:w-56">
            <CardContent className="flex flex-col gap-1 p-3">
                <p className="px-3 pb-2 pt-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    Panel Pengaturan
                </p>
                {items.map((s) => (
                    <button
                        key={s.key}
                        type="button"
                        onClick={() => onSectionChange(s.key)}
                        aria-current={section === s.key ? "page" : undefined}
                        className={cn(
                            "flex items-center gap-3 rounded-md border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                            section === s.key
                                ? "border-primary/30 bg-primary/10 text-primary"
                                : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                        )}
                    >
                        {s.icon}
                        {s.label}
                    </button>
                ))}
            </CardContent>
        </Card>
    );
}
