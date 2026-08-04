import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

interface GroupMemberCardProps {
    member: ResponseForecastGroupMemberDTO;
    onRemove: (fgSlug: string) => void;
}

const ROLE_STYLES: Record<string, string> = {
    ANCHOR: "border-primary/30 bg-primary/10 text-primary",
    MIRROR: "border-info/30 bg-info/10 text-info",
    FULL_ATOM: "border-success/30 bg-success/10 text-success",
    INDEPENDENT: "border-border bg-muted text-muted-foreground",
};

export function GroupMemberCard({ member, onRemove }: GroupMemberCardProps) {
    return (
        <div className="flex items-center gap-3 rounded-md border border-border bg-card p-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                {/* Code + Name */}
                <div className="flex items-center gap-2">
                    {member.fg_code && (
                        <span className="text-[10px] font-bold text-muted-foreground">{member.fg_code}</span>
                    )}
                    <span className="truncate text-sm font-bold text-foreground">{member.fg_name}</span>
                </div>

                {/* Role + Mirror + Percentages */}
                <div className="flex flex-wrap items-center gap-2">
                    {member.role && (
                        <StatusPill
                            className={cn(
                                "border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                ROLE_STYLES[member.role] || ROLE_STYLES.INDEPENDENT,
                            )}
                        >
                            {member.role}
                        </StatusPill>
                    )}
                    {member.mirror_source_fg_slug && (
                        <span className="text-[10px] text-muted-foreground">
                            ← {member.mirror_source_fg_slug}
                        </span>
                    )}
                    <span className="text-[10px] text-muted-foreground">
                        EDAR: {member.distribution_percentage}%
                    </span>
                    {member.reference_distribution_percentage !== null && (
                        <span className="text-[10px] text-muted-foreground">
                            ACUAN: {member.reference_distribution_percentage}%
                        </span>
                    )}
                </div>
            </div>

            {/* Remove */}
            <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => onRemove(member.fg_slug)}
                className="size-8 shrink-0 rounded-md hover:bg-destructive/10 hover:text-destructive"
                aria-label={`Hapus ${member.fg_name}`}
            >
                <X className="size-4" />
            </Button>
        </div>
    );
}