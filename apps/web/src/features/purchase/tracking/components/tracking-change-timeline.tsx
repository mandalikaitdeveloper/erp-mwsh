import { useState } from "react";
import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import type { TrackingChangeLabels } from "../tracking-change";
import { TrackingChangeItem } from "./tracking-change-item";

type ChangeFilter = "ALL" | ResponsePurchaseTrackingChangeDTO["target"];

const FILTERS: { key: ChangeFilter; label: string }[] = [
    { key: "ALL", label: "Semua" },
    { key: "PRODUCTION", label: "Item" },
    { key: "SHIPMENT", label: "Pengiriman" },
];

export type TrackingChangeTimelineProps = {
    /** The loaded page, newest first. The filter narrows this page only. */
    changes: ResponsePurchaseTrackingChangeDTO[];
    labels: TrackingChangeLabels;
};

/** The history timeline with the filter chips Semua, Item, and Pengiriman. */
export function TrackingChangeTimeline({ changes, labels }: TrackingChangeTimelineProps) {
    const [filter, setFilter] = useState<ChangeFilter>("ALL");
    const shown = filter === "ALL" ? changes : changes.filter((change) => change.target === filter);
    return (
        <div className="flex flex-col gap-3">
            <div role="group" aria-label="Filter riwayat" className="flex flex-wrap gap-2">
                {FILTERS.map((entry) => {
                    const active = entry.key === filter;
                    return (
                        <Button key={entry.key} type="button" size="sm" variant={active ? "secondary" : "ghost"} aria-pressed={active} onClick={() => setFilter(entry.key)}>
                            {entry.label}
                        </Button>
                    );
                })}
            </div>
            {shown.length === 0 ? (
                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Tidak ada perubahan pada filter ini di halaman ini</p>
            ) : (
                <ol className="flex flex-col">
                    {shown.map((change) => <TrackingChangeItem key={change.id} change={change} labels={labels} />)}
                </ol>
            )}
        </div>
    );
}
