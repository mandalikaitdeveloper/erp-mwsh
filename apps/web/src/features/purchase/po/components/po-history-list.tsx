import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatWib } from "@/lib/utils";

export type HistoryField = { label: string; before: string; after: string };

/** Display values only. Draft changes and issued PO events retain their separate API contracts. */
export type HistoryActivity = {
    id: string;
    icon: LucideIcon;
    title: string;
    actor: string;
    date: Date;
    summary?: string;
    fields: HistoryField[];
    notes: string[];
    reason?: string | null;
    reasonLabel?: string;
};

export function fieldSummary(fields: HistoryField[]): string {
    const first = fields.slice(0, 2).map((field) => field.label).join(", ");
    return fields.length > 2 ? first + ", dan " + (fields.length - 2) + " lainnya" : first;
}

function Comparison({ fields }: { fields: HistoryField[] }) {
    return (
        <Table aria-label="Perbandingan perubahan" className="table-fixed text-left [&_tr]:border-muted [&_tr]:hover:bg-transparent
            @max-[33rem]:[&_tr]:grid @max-[33rem]:[&_tr]:grid-cols-2
            [&_th]:h-auto [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:tracking-normal [&_th]:whitespace-normal [&_th]:normal-case
            [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:text-[13px] [&_td]:whitespace-pre-line">
            <TableHeader>
                <TableRow>
                    <TableHead scope="col" className="w-[30%] @max-[33rem]:sr-only">Perubahan</TableHead>
                    <TableHead scope="col">Sebelum</TableHead>
                    <TableHead scope="col">Sesudah</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {fields.map(({ label, before, after }, index) => (
                    <TableRow key={index}>
                        <TableHead scope="row" className="align-top text-foreground @max-[33rem]:col-span-2 @max-[33rem]:pb-0">{label}</TableHead>
                        <TableCell className="text-muted-foreground">{before}</TableCell>
                        <TableCell className="font-medium">{after}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

function ActivityDetails({ entry }: { entry: HistoryActivity }) {
    return (
        <CollapsibleContent className="bg-background px-4 pb-4 @min-[33rem]:pl-17">
            <div className="relative z-10 divide-y overflow-hidden rounded-md border bg-card text-[13px]">
                {entry.fields.length > 0 && <Comparison fields={entry.fields} />}
                {entry.notes.length > 0 && <div className="space-y-1 px-3 py-2">
                    {entry.notes.map((text, index) => <p key={index}>{text}</p>)}
                </div>}
                {entry.reason && <div className="px-3 py-2">
                    <p className="font-semibold">{entry.reasonLabel ?? "Alasan perubahan"}</p>
                    <p className="whitespace-pre-line">{entry.reason}</p>
                </div>}
            </div>
        </CollapsibleContent>
    );
}

function Activity({ entry, open, onToggle }: { entry: HistoryActivity; open: boolean; onToggle: () => void }) {
    const Icon = entry.icon;
    const onlySummary = entry.notes.length === 1 && entry.notes[0] === entry.summary;
    const canExpand = !!(entry.fields.length || (entry.notes.length && !onlySummary) || entry.reason || (entry.summary?.length ?? 0) > 50);
    const ref = useRef<HTMLLIElement>(null);

    // When the previous row closes, the new selection can move behind the sticky PO header.
    useLayoutEffect(() => {
        const row = ref.current;
        if (!open || !row) return;
        const container = row.closest<HTMLElement>("[data-history-scroll], main");
        if (!container) return;
        const top = (container.querySelector("header") ?? container).getBoundingClientRect();
        const edge = container.matches("main") ? top.bottom + 8 : top.top;
        const bounds = row.getBoundingClientRect();
        if (bounds.top < edge || bounds.bottom > container.getBoundingClientRect().bottom) {
            container.scrollBy?.({ top: bounds.top - edge });
        }
    }, [open]);

    const content = <>
        <span className={cn("relative z-10 grid size-8 place-items-center rounded-full bg-muted text-primary @max-[46rem]:self-start", open && "bg-primary text-primary-foreground")}>
            <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 space-y-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">{entry.title}</span>
                {entry.fields.length > 1 && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-primary @max-[33rem]:hidden">
                    {entry.fields.length} perubahan
                </span>}
            </span>
            {entry.summary && !(open && entry.notes.includes(entry.summary)) && <span className="line-clamp-2 text-[13px] text-muted-foreground">{entry.summary}</span>}
        </span>
        <span className="col-start-2 col-end-4 flex min-w-0 flex-wrap gap-x-1 text-xs text-muted-foreground
            @min-[46rem]:col-start-3 @min-[46rem]:grid @min-[46rem]:max-w-72 @min-[46rem]:gap-y-0.5 @min-[46rem]:text-right">
            <span className="font-medium text-foreground @max-[46rem]:after:ml-1 @max-[46rem]:after:content-['·']">{entry.actor}</span>
            <span>{formatWib(entry.date)}</span>
        </span>
        {canExpand && <ChevronDown aria-hidden className={cn("col-start-3 row-start-1 size-5 text-primary @min-[46rem]:col-start-4", open && "rotate-180")} />}
    </>;
    const layout = "grid h-auto w-full grid-cols-[2rem_minmax(0,1fr)_1.25rem] items-center gap-x-3 gap-y-1 rounded-none px-4 py-4 text-left text-sm leading-relaxed font-normal whitespace-normal @min-[46rem]:grid-cols-[2rem_minmax(0,1fr)_auto_1.25rem] @min-[46rem]:px-5";
    return (
        <Collapsible asChild open={open} onOpenChange={onToggle}>
            <li ref={ref} className="relative before:pointer-events-none not-last:before:absolute not-last:before:top-10 not-last:before:-bottom-10 not-last:before:left-8 not-last:before:w-px not-last:before:bg-border @min-[46rem]:not-last:before:left-9
                not-last:after:absolute not-last:after:right-4 not-last:after:bottom-0 not-last:after:left-16 not-last:after:h-px not-last:after:bg-muted">
                {canExpand ? <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" className={cn(layout, "hover:bg-background focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset data-[state=open]:bg-background")}>
                        {content}
                    </Button>
                </CollapsibleTrigger> : <div className={layout}>{content}</div>}
                {canExpand && <ActivityDetails entry={entry} />}
            </li>
        </Collapsible>
    );
}

export function PoHistoryList({ rows }: { rows: HistoryActivity[] }) {
    const [selected, setSelected] = useState<string | null>(null);
    return (
        <ol className="@container min-w-0 [overflow-wrap:anywhere]">
            {rows.map((entry) => <Activity key={entry.id} entry={entry} open={selected === entry.id}
                onToggle={() => setSelected(selected === entry.id ? null : entry.id)} />)}
        </ol>
    );
}
