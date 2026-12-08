import { Search, X } from "lucide-react";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import type { ResponseSalesAnalyticsChannelDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { resolvePeriodChange, type SalesAnalyticsMonth } from "../sales-analytics-format";
import { ChannelFilter } from "./channel-filter";

interface Props {
    search: string;
    onSearchChange: (value: string) => void;
    /** The period of the URL, or the server window (`periods`) when the URL has none. */
    start: SalesAnalyticsMonth | undefined;
    end: SalesAnalyticsMonth | undefined;
    onPeriodChange: (start: SalesAnalyticsMonth, end: SalesAnalyticsMonth) => void;
    channels: readonly ResponseSalesAnalyticsChannelDTO[];
    channelCodes: readonly string[];
    channelsLoading: boolean;
    channelsError: boolean;
    onChannelsRetry: () => void;
    onChannelsChange: (codes: string[]) => void;
    hasActiveFilter: boolean;
    onReset: () => void;
}

export function FilterRow({
    search, onSearchChange, start, end, onPeriodChange, channels, channelCodes, channelsLoading, channelsError, onChannelsRetry,
    onChannelsChange, hasActiveFilter, onReset,
}: Props) {
    // A month after the latest closed period is not selectable (BR5).
    const max = latestClosedPeriod();
    return (
        <div role="group" aria-label="Cari dan Filter Sales Analytics" className="grid grid-cols-1 items-end gap-3 border-b border-border p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-[minmax(12rem,2fr)_repeat(2,minmax(9rem,1fr))_minmax(12rem,2fr)_auto]">
            <InputGroup className="min-w-0 rounded-md bg-card shadow-none">
                <InputGroupAddon>
                    <Search aria-hidden="true" className="size-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                    placeholder="Cari SKU atau nama…"
                    aria-label="Cari SKU atau nama"
                    value={search}
                    className="h-9 text-sm"
                    onChange={(event) => onSearchChange(event.target.value)}
                />
                {search && (
                    <InputGroupAddon align="inline-end">
                        <InputGroupButton size="icon-xs" aria-label="Hapus Kata Kunci" onClick={() => onSearchChange("")}>
                            <X aria-hidden="true" />
                        </InputGroupButton>
                    </InputGroupAddon>
                )}
            </InputGroup>
            <div className="flex min-w-0 flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Dari Bulan</Label>
                <MonthPicker
                    value={start}
                    max={max}
                    placeholder="Dari Bulan"
                    onChange={(picked) => {
                        const next = resolvePeriodChange("start", picked, start, end);
                        onPeriodChange(next.start, next.end);
                    }}
                />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Sampai Bulan</Label>
                <MonthPicker
                    value={end}
                    max={max}
                    placeholder="Sampai Bulan"
                    onChange={(picked) => {
                        const next = resolvePeriodChange("end", picked, start, end);
                        onPeriodChange(next.start, next.end);
                    }}
                />
            </div>
            {channelsError ? (
                <div role="alert" className="flex min-w-0 flex-col gap-1.5">
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Channel</Label>
                    <div className="flex h-9 items-center gap-2 text-sm text-destructive">
                        <span>Channel gagal dimuat.</span>
                        <Button type="button" variant="outline" size="sm" onClick={onChannelsRetry}>Coba lagi</Button>
                    </div>
                </div>
            ) : (
                <ChannelFilter channels={channels} selected={channelCodes} isLoading={channelsLoading} onChange={onChannelsChange} />
            )}
            {hasActiveFilter && (
                <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={onReset}>
                    Reset filter
                </Button>
            )}
        </div>
    );
}
