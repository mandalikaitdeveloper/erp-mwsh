import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import type { ResponseFGDTO } from "../../fg.schema";

// IM19: the list shows the active roles of the item. ui.md "Wording": "FG", "RM", "FG + RM".
export const roleBadgeLabel = (roles: ResponseFGDTO["roles"]): string =>
    ["FG", "RM"].filter((role) => roles.some((active) => active === role)).join(" + ");

export function RoleBadge({ roles }: { roles: ResponseFGDTO["roles"] }) {
    const label = roleBadgeLabel(roles);
    if (label === "") return <span className="text-xs text-muted-foreground">—</span>;
    return (
        <StatusPill className={cn(roles.length > 1 ? "border-info/25 bg-info/10 text-info" : "border-border bg-muted text-muted-foreground")}>
            {label}
        </StatusPill>
    );
}
