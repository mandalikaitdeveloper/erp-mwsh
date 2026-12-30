import { useLayoutEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, ChevronUp, Factory, ListFilter, NotebookPen, Package, Truck } from "lucide-react";
import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PoHistoryList, fieldSummary, type HistoryActivity } from "@/features/purchase/po/components/po-history-list";
import { trackingChangeDetails, type TrackingChangeLabels } from "../tracking-change";

const PREVIEW_SIZE = 3;
const TYPES = {
    PRODUCTION: { icon: Factory, label: "Item" },
    PRODUCTION_BATCH: { icon: Package, label: "Item" },
    SHIPMENT: { icon: Truck, label: "Pengiriman" },
    PO_ETA: { icon: CalendarClock, label: "ETA PO" },
    REMARK: { icon: NotebookPen, label: "Keterangan" },
} as const;
export const ALL_CHANGE_TYPES = "Semua jenis";
export type ChangeType = typeof ALL_CHANGE_TYPES | (typeof TYPES)[keyof typeof TYPES]["label"];

type ChangePage = {
    changes: ResponsePurchaseTrackingChangeDTO[];
    selected: ChangeType;
    paged: boolean;
};

export function ChangeTypeMenu({ changes, selected, paged, onSelect }: ChangePage & { onSelect: (type: ChangeType) => void }) {
    const counts = new Map<ChangeType, number>([[ALL_CHANGE_TYPES, changes.length]]);
    for (const { target } of changes) {
        const { label } = TYPES[target];
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    if (!paged && counts.size <= 2 && selected === ALL_CHANGE_TYPES) return null;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="h-11 px-1 text-primary focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label={"Filter jenis, " + selected}>
                    <ListFilter aria-hidden="true" />
                    <span className="hidden min-[431px]:inline">{selected}</span>
                    <span className="min-[431px]:hidden">Filter</span>
                    <ChevronDown aria-hidden="true" className="max-[431px]:hidden" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuLabel>{paged ? "Jenis di halaman ini" : "Jenis perubahan"}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={selected} onValueChange={value => {
                    const type = Array.from(counts.keys()).find(label => label === value);
                    if (type) onSelect(type);
                }}>
                    {Array.from(counts, ([type, count]) => (
                        <DropdownMenuRadioItem key={type} value={type} className="min-h-11 justify-between">
                            {type}<span className="text-xs tabular-nums text-muted-foreground">{count}</span>
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function activity(change: ResponsePurchaseTrackingChangeDTO, labels: TrackingChangeLabels): HistoryActivity {
    const { title, subject, fields: allFields } = trackingChangeDetails(change, labels);
    const version = change.target === "REMARK" ? allFields.find(field => field.label === "version") : undefined;
    const fields = allFields.filter(field => field !== version);
    const notes: string[] = [];
    if (subject && subject.length > 40) notes.push(subject);
    if (version) notes.push("Versi data " + (change.before ? version.before + " → " : "") + version.after);
    const summary = subject ?? (fields.length === 1 ? fields[0]?.after : fieldSummary(fields));
    return {
        id: change.id,
        title,
        icon: TYPES[change.target].icon,
        actor: change.act_as_target_email ? change.actor_email + " · atas nama " + change.act_as_target_email : change.actor_email,
        date: change.created_at,
        fields,
        notes,
        reason: change.reason,
        summary: summary ?? "",
    };
}

export function TrackingChangePreview({ changes, labels, selected, paged }: ChangePage & { labels: TrackingChangeLabels }) {
    const [expanded, setExpanded] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    // The disclosure moves below the new rows. Continue at the first newly visible activity.
    useLayoutEffect(() => {
        if (!expanded) return;
        const row = list.current?.querySelectorAll("ol > li")[PREVIEW_SIZE];
        if (!(row instanceof HTMLElement)) return;
        const target = row.querySelector("button") ?? row;
        if (target === row) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: "center" });
    }, [expanded]);
    const matches = selected === ALL_CHANGE_TYPES ? changes : changes.filter(change => TYPES[change.target].label === selected);
    const visible = expanded ? matches : matches.slice(0, PREVIEW_SIZE);
    const more = matches.length - PREVIEW_SIZE;
    return (
        <>
            {(paged || selected !== ALL_CHANGE_TYPES) && (
                <p role="status" className="border-b bg-background px-4 py-2 text-xs text-muted-foreground sm:px-5">
                    {selected} · {matches.length} aktivitas{paged && " di halaman ini"}
                </p>
            )}
            {matches.length === 0
                ? <p className="p-4 text-sm text-muted-foreground">Tidak ada perubahan untuk jenis ini. Pilih jenis lain atau buka halaman lain.</p>
                : <div ref={list}><PoHistoryList rows={visible.map(change => activity(change, labels))} /></div>}
            {more > 0 && (
                <Button type="button" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
                    className="min-h-11 w-full rounded-none border-t text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset">
                    {expanded ? <><ChevronUp aria-hidden="true" />Tampilkan lebih sedikit</> : <><ChevronDown aria-hidden="true" />Tampilkan {more} lainnya</>}
                </Button>
            )}
        </>
    );
}
