import { Layers, AlertTriangle, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { StatusPill } from "@/components/ui/status-pill";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import type { ResponseForecastGroupSummaryDTO } from "@erp/shared/forecast/settings/group.schema";

const GROUP_PAGE_SIZES = [25, 50, 100] as const;

interface GroupListPagination {
    total: number;
    page: number;
    take: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (take: number) => void;
}

interface GroupListProps {
    groups: ResponseForecastGroupSummaryDTO[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    search: string;
    onSearchChange: (value: string) => void;
    pagination?: GroupListPagination;
}

export function GroupList({
    groups,
    selectedId,
    onSelect,
    search,
    onSearchChange,
    pagination,
}: GroupListProps) {
    const totalPages = pagination
        ? Math.max(1, Math.ceil(pagination.total / pagination.take))
        : 1;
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

            {/* Pagination */}
            {pagination && pagination.total > 0 && (
                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Baris
                        </span>
                        <Select
                            value={pagination.take.toString()}
                            onValueChange={(v) => pagination.onPageSizeChange(Number(v))}
                        >
                            <SelectTrigger size="sm" className="h-7 w-auto gap-1 px-2 text-xs font-bold">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent align="start" className="min-w-0">
                                {GROUP_PAGE_SIZES.map((s) => (
                                    <SelectItem key={s} value={s.toString()} className="text-xs">
                                        {s}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <div className="flex h-7 items-center justify-center rounded-md bg-muted/50 px-2.5 text-xs font-bold tabular-nums text-foreground">
                            {pagination.page}
                            <span className="mx-1.5 font-normal text-muted-foreground">/</span>
                            {totalPages}
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none"
                            onClick={() => pagination.onPageChange(pagination.page - 1)}
                            disabled={pagination.page <= 1}
                            aria-label="Halaman sebelumnya"
                        >
                            <ChevronLeft size={14} />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7 rounded-md shadow-none"
                            onClick={() => pagination.onPageChange(pagination.page + 1)}
                            disabled={pagination.page >= totalPages}
                            aria-label="Halaman berikutnya"
                        >
                            <ChevronRight size={14} />
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
