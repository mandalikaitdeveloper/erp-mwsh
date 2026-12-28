import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { reviewRows, type SelectedMaterial } from "../planning-state";
import { PRIORITY_LABELS } from "./priority-labels";

export function RmSelectionReview({ selection, rows, page, order, jump, invalidated }: {
    selection: ReturnType<typeof useTableReportSelection>;
    rows?: ResponseForecastRmDTO[];
    invalidated: boolean;
    page: number;
    order: string;
    jump: (page: number) => void;
}) {
    const [open, setOpen] = useState(false);
    const previous = useRef<{order: string; items: SelectedMaterial[]}>({order, items: []});
    const items = reviewRows(previous.current.items, selection.selectedIds, rows ?? [], rows ? page : undefined, !invalidated && previous.current.order === order);
    useLayoutEffect(() => { previous.current = {items, order}; });
    const groups = new Map<number, SelectedMaterial[]>();
    for (const item of items) {
        const key = item.page ?? 0;
        const group = groups.get(key) ?? [];
        group.push(item);
        groups.set(key, group);
    }
    const here = rows ? groups.get(page)?.length ?? 0 : 0;
    return <>
        <Tooltip><TooltipTrigger asChild>
            <Button aria-label="Batal pilih" className="size-11 shrink-0" variant="ghost" size="icon" onClick={selection.clearSelection}><X/></Button>
        </TooltipTrigger><TooltipContent>Batal pilih</TooltipContent></Tooltip>
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" className="mr-auto h-12 min-w-0 gap-1 max-lg:flex-1 max-lg:justify-start px-0 text-left lg:mr-1">
                    <span className="flex flex-col text-xs font-semibold text-foreground">{items.length} dipilih
                        <span className="whitespace-normal text-[10px] leading-tight font-medium text-muted-foreground">
                            {rows ? `${here} di sini · ${items.length - here} di hlm. lain` : "Menunggu data halaman"}
                        </span>
                    </span><ChevronDown className="size-3"/>
                </Button>
            </SheetTrigger>
            <SheetContent className="w-full overflow-y-auto sm:max-w-md">
                <SheetHeader><SheetTitle>RM terpilih ({items.length})</SheetTitle>
                    <SheetDescription>Unduh mencakup semua pilihan. Aksi hanya berlaku di halaman aktif.</SheetDescription>
                </SheetHeader>
                {[...groups].sort(([a],[b]) => a-b).map(([key, group]) => <section key={key} className="px-4 pb-4 text-xs">
                    <div className="flex items-center justify-between rounded bg-muted px-3 py-2 font-semibold">
                        {key ? `Halaman ${key} · ${group.length} RM` : "Posisi perlu diperiksa"}
                        {key === page ? " · Aktif" : key > 0 && <Button variant="ghost" size="sm" onClick={() => { setOpen(false); jump(key); }}>Buka halaman</Button>}
                    </div>
                    {group.map(row => <div key={row.item_id} className="flex items-center justify-between gap-2 border-b py-2">
                        <div className="min-w-0 break-words"><strong>{row.name}</strong>
                            <p>{row.sku} · {row.work_order_priority ? PRIORITY_LABELS[row.work_order_priority] : "Tanpa WO"}</p>
                            {key !== page && <small>Terakhir dilihat</small>}
                        </div>
                        <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Hapus ${row.sku} dari pilihan`}
                            onClick={() => selection.onRowSelectionChange(current => ({...current, [row.item_id]:false}))}><X/></Button>
                    </div>)}
                </section>)}
            </SheetContent>
        </Sheet>
    </>;
}
