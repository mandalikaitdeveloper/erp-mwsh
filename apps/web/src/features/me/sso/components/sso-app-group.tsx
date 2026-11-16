import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { isSafeRedirectTarget } from "../sso.authorize";
import { useSsoApps } from "../use.sso";

type Props = { collapsed?: boolean };

// Sidebar group "Aplikasi" (docs/modules/sso/ui.md). The server already filters by BR6 and BR7.
// Hidden while loading, on error, and when empty: navigation shows no error block.
export function SsoAppGroup({ collapsed = false }: Props) {
    const { apps, isLoading, isError } = useSsoApps();
    // FS03: the URL is admin data. Only http and https URLs become a link.
    const items = apps.filter((app) => isSafeRedirectTarget(app.sso_launch_url));
    if (isLoading || isError || items.length === 0) return null;

    return (
        <div className="flex flex-col gap-0.5">
            {!collapsed && (
                <span className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-sidebar-foreground/35">Aplikasi</span>
            )}
            {items.map((app) => (
                <a
                    key={app.code}
                    href={app.sso_launch_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={collapsed ? app.name : undefined}
                    className={cn(
                        "group flex items-center gap-3 rounded-md px-3 py-2 text-[13px] text-sidebar-foreground/65 transition-all duration-200 hover:translate-x-[2px] hover:bg-card/[0.04] hover:text-sidebar-foreground",
                        collapsed && "justify-center px-0",
                    )}
                >
                    <ExternalLink className="size-4 shrink-0 transition-transform group-hover:scale-110" aria-hidden />
                    {!collapsed && <span className="truncate">{app.name}</span>}
                </a>
            ))}
        </div>
    );
}
