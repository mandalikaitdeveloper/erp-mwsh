import { useState } from "react";
import { ChevronDown, FilterX, History, Search } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { StatusPill } from "@/components/ui/status-pill";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { DatePickerFilter } from "@/components/ui/form/date-picker";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { cn } from "@/lib/utils";
import { FORECAST_HISTORY_ACTION, FORECAST_HISTORY_ENTITY } from "@erp/shared";
import type { ForecastHistoryActionDTO, ForecastHistoryEntityDTO } from "@erp/shared";
import type { ResponseForecastHistoryDTO } from "@erp/shared/forecast/settings/history.schema";
import { useHistoryQuery, useHistoryTableState } from "@/features/forecast/settings/use.settings";
import { SnapshotDiff } from "./history-snapshot-diff";

function formatDate(value: Date | string | null | undefined): string {
    if (value === null || value === undefined || value === "") return "—";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const ENTITY_STYLES: Record<ForecastHistoryEntityDTO, string> = {
    SETTINGS: "border-info/25 bg-info/10 text-info",
    GROUP: "border-primary/25 bg-primary/10 text-primary",
    PERCENTAGE: "border-success/25 bg-success/10 text-success",
    BOOTSTRAP: "border-warning/25 bg-warning/10 text-warning",
};

const ACTION_STYLES: Record<ForecastHistoryActionDTO, string> = {
    CREATE: "border-success/25 bg-success/10 text-success",
    UPDATE: "border-info/25 bg-info/10 text-info",
    DELETE: "border-destructive/25 bg-destructive/10 text-destructive",
    CONFIRM: "border-warning/25 bg-warning/10 text-warning",
};

interface HistoryRowProps {
    item: ResponseForecastHistoryDTO;
    expanded: boolean;
    onToggle: () => void;
}

function HistoryRow({ item, expanded, onToggle }: HistoryRowProps) {
    return (
        <Collapsible
            open={expanded}
            onOpenChange={() => onToggle()}
            className="rounded-md border border-border bg-card"
        >
            <div className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <CollapsibleTrigger asChild>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md text-muted-foreground"
                        aria-label={expanded ? "Ciutkan detail" : "Perluas detail"}
                    >
                        <ChevronDown
                            className={cn(
                                "size-4 transition-transform duration-200",
                                expanded && "rotate-180",
                            )}
                        />
                    </Button>
                </CollapsibleTrigger>
                <StatusPill
                    className={cn(
                        "border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                        ENTITY_STYLES[item.entity_type],
                    )}
                >
                    {item.entity_type}
                </StatusPill>
                <StatusPill
                    className={cn(
                        "border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                        ACTION_STYLES[item.action],
                    )}
                >
                    {item.action}
                </StatusPill>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-foreground">{item.actor_email}</span>
                        <span className="text-[10px] text-muted-foreground">{formatDate(item.created_at)}</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                        {item.reason ? (
                            <span className="italic">{item.reason}</span>
                        ) : (
                            <span className="italic">Tanpa alasan</span>
                        )}
                    </div>
                </div>
            </div>
            <CollapsibleContent className="overflow-hidden border-t border-border px-4 py-3">
                <SnapshotDiff before={item.before} after={item.after} />
            </CollapsibleContent>
        </Collapsible>
    );
}

export function HistoryPanel() {
    const {
        queryParams,
        actor,
        setActor,
        setEntityType,
        setAction,
        setStartDate,
        setEndDate,
        resetFilters,
        hasFilters,
        setPage,
        setPageSize,
    } = useHistoryTableState();
    const { data: items, meta, isLoading, isError } = useHistoryQuery(queryParams);
    const [expandedId, setExpandedId] = useState<number | null>(null);

    if (isLoading) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center gap-3 p-6">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <History className="size-5 text-primary" />
                    </div>
                    <div>
                        <div className="text-base font-bold text-foreground">Audit History</div>
                        <p className="text-[11px] text-muted-foreground">Memuat riwayat konfigurasi...</p>
                    </div>
                </CardHeader>
            </Card>
        );
    }

    if (isError) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <p className="text-sm text-destructive">Riwayat konfigurasi gagal dimuat.</p>
                </CardContent>
            </Card>
        );
    }

    const total = meta?.total ?? 0;
    const page = meta?.page ?? 1;
    const take = meta?.take ?? 25;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="flex flex-row items-center gap-3 p-6">
                <div className="rounded-md bg-primary/10 p-2.5">
                    <History className="size-5 text-primary" />
                </div>
                <div>
                    <div className="text-base font-bold text-foreground">Audit History</div>
                    <p className="text-[11px] text-muted-foreground">
                        Riwayat perubahan pengaturan, grup, growth, dan bootstrap.
                    </p>
                </div>
            </CardHeader>

            {/* Filters */}
            <CardContent className="border-t border-border p-6">
                <div
                    role="group"
                    aria-label="Filter Riwayat"
                    className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4"
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-2">
                            <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                Entitas
                            </label>
                            <SelectFilter
                                value={queryParams.entity_type ?? "all"}
                                onChange={(value) =>
                                    setEntityType(value === "all" ? undefined : (value as ForecastHistoryEntityDTO))
                                }
                                onReset={() => setEntityType(undefined)}
                                options={[
                                    { value: "all", label: "Semua" },
                                    ...FORECAST_HISTORY_ENTITY.map((entity) => ({
                                        value: entity,
                                        label: entity,
                                    })),
                                ]}
                                placeholder="Semua"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                Aksi
                            </label>
                            <SelectFilter
                                value={queryParams.action ?? "all"}
                                onChange={(value) =>
                                    setAction(value === "all" ? undefined : (value as ForecastHistoryActionDTO))
                                }
                                onReset={() => setAction(undefined)}
                                options={[
                                    { value: "all", label: "Semua" },
                                    ...FORECAST_HISTORY_ACTION.map((action) => ({
                                        value: action,
                                        label: action,
                                    })),
                                ]}
                                placeholder="Semua"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                Aktor
                            </label>
                            <InputGroup className="bg-card">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    type="text"
                                    placeholder="Cari email..."
                                    value={actor}
                                    onChange={(e) => setActor(e.target.value)}
                                    className="h-9 text-sm"
                                />
                            </InputGroup>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-2">
                                <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                    Dari
                                </label>
                                <DatePickerFilter
                                    value={queryParams.start_date ?? undefined}
                                    onChange={(value) => setStartDate(value)}
                                    onReset={() => setStartDate(undefined)}
                                    placeholder="Pilih tanggal"
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                                    Sampai
                                </label>
                                <DatePickerFilter
                                    value={queryParams.end_date ?? undefined}
                                    onChange={(value) => setEndDate(value)}
                                    onReset={() => setEndDate(undefined)}
                                    placeholder="Pilih tanggal"
                                />
                            </div>
                        </div>
                    </div>

                    {hasFilters && (
                        <div className="flex justify-end">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={resetFilters}
                                className="h-8 text-xs"
                            >
                                <FilterX className="mr-1 size-3.5" />
                                Reset Filter
                            </Button>
                        </div>
                    )}
                </div>
            </CardContent>

            {/* History rows */}
            <CardContent className="border-t border-border p-6">
                {items.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-10">
                        <History className="size-8 text-muted-foreground/30" />
                        <p className="text-sm text-muted-foreground">
                            Belum ada riwayat konfigurasi.
                        </p>
                    </div>
                ) : (
                    <div className="flex flex-col gap-2">
                        {items.map((item) => (
                            <HistoryRow
                                key={item.id}
                                item={item}
                                expanded={expandedId === item.id}
                                onToggle={() => setExpandedId(expandedId === item.id ? null : item.id)}
                            />
                        ))}
                    </div>
                )}
            </CardContent>

            {total > 0 && (
                <CardContent className="border-t border-border p-4">
                    <DataTablePagination
                        page={page}
                        take={take}
                        total={total}
                        onPageChange={setPage}
                        onPageSizeChange={setPageSize}
                    />
                </CardContent>
            )}
        </Card>
    );
}
