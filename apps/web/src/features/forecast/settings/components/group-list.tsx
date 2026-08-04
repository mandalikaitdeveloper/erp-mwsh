import { Layers, AlertTriangle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { StatusPill } from "@/components/ui/status-pill";
import type { ResponseForecastGroupSummaryDTO } from "@erp/shared/forecast/settings/group.schema";

interface GroupListProps {
    groups: ResponseForecastGroupSummaryDTO[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    search: string;
    onSearchChange: (value: string) => void;
}

export function GroupList({ groups, selectedId, onSelect, search, onSearchChange }: GroupListProps) {
    return (
        <div className="flex flex-col gap-3">
            {/* Search */}
            <InputGroup className="bg-card">
                <InputGroupAddon>
                    <Search className="h-4 w-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                    type="text"
                    placeholder="Cari grup..."
                    value={search}
                    onChange={(e) => onSearchChange(e.target.value)}
                    className="h-9 text-sm"
                />
            </InputGroup>

            {/* Group list */}
            {groups.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                    {search
                        ? "Tidak ada grup yang cocok dengan pencarian."
                        : "Belum ada grup FG. Buat grup baru atau jalankan saran grup."}
                </p>
            ) : (
                <div className="flex flex-col gap-1">
                    {groups.map((g) => (
                        <button
                            key={g.id}
                            type="button"
                            onClick={() => onSelect(g.id)}
                            className={cn(
                                "flex items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors",
                                selectedId === g.id
                                    ? "border-primary/30 bg-primary/5 text-foreground"
                                    : "border-border bg-card text-muted-foreground hover:border-primary/20 hover:bg-muted/50",
                            )}
                        >
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10">
                                <Layers className="size-4 text-primary" />
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-bold text-foreground">{g.name}</span>
                                    {g.is_others && (
                                        <StatusPill className="border px-1.5 py-0 text-[9px] font-black uppercase tracking-widest">
                                            Others
                                        </StatusPill>
                                    )}
                                </div>
                                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                                    <span>{g.member_count} FG</span>
                                    <span>EDAR {g.totals.edar}%</span>
                                    <span>ACUAN {g.totals.acuan}%</span>
                                </div>
                            </div>
                            {g.warning_count > 0 && (
                                <StatusPill className="border-warning/25 bg-warning/10 text-warning border px-2 py-0.5 text-[10px] font-black">
                                    <AlertTriangle className="mr-1 size-3" />
                                    {g.warning_count}
                                </StatusPill>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
