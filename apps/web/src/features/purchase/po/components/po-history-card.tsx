import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { listPageCount } from "@erp/shared/lib/boundary";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PO_HISTORY_PAGE_SIZE as pageSize } from "../po.queries";
import { PoHistoryList, type HistoryActivity } from "./po-history-list";

export type HistoryContext = { identity?: string; version?: number };
type HistorySource = {
    total: number;
    rows: (page: number, limit: number) => HistoryActivity[];
    loadedPages?: number;
    fetchMore?: () => Promise<boolean>;
    busy?: boolean;
};

const previewSize = 3;

function HistoryArchive({ total, rows, loadedPages, fetchMore, busy }: HistorySource) {
    const [index, setIndex] = useState(0);
    const [failed, setFailed] = useState(false);
    const list = useRef<HTMLDivElement>(null);
    const pages = listPageCount(total, pageSize);
    const current = Math.min(index, pages - 1);
    const entries = rows(current, pageSize);

    useEffect(() => {
        if (list.current) {
            list.current.scrollTop = 0;
            list.current.focus({ preventScroll: true });
        }
    }, [current]);

    async function next() {
        setFailed(false);
        if (fetchMore && loadedPages === current + 1 && !(await fetchMore())) {
            setFailed(true);
            return;
        }
        setIndex(current + 1);
    }

    return <>
        <div ref={list} data-history-scroll tabIndex={0} aria-label="Aktivitas PO" role="region"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset">
            <PoHistoryList key={current} rows={entries} />
        </div>
        {failed && <div role="alert" className="flex items-center justify-between gap-2 border-t px-4 py-2 text-sm text-destructive">
            Halaman berikutnya gagal dimuat.
            <Button type="button" variant="outline" size="sm" onClick={() => void next()} disabled={busy}>Coba lagi</Button>
        </div>}
        <div className={cn("flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-3 text-xs md:px-5",
            import.meta.env.DEV && "pr-16 md:pr-16")}>
            <span aria-live="polite" aria-busy={busy} className="text-muted-foreground">
                {current * pageSize + 1}–{current * pageSize + entries.length} dari {total} aktivitas
            </span>
            {pages > 1 && <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" aria-label="Halaman sebelumnya"
                    className="size-10" disabled={busy || current === 0} onClick={() => { setFailed(false); setIndex(current - 1); }}><ChevronLeft /></Button>
                <span className="font-medium tabular-nums">{current + 1} / {pages}</span>
                <Button type="button" variant="outline" size="icon" aria-label="Halaman berikutnya"
                    className="size-10" disabled={busy || current + 1 >= pages} onClick={() => void next()}><ChevronRight /></Button>
            </div>}
        </div>
    </>;
}

/** Back closes this read-only layer without changing the PO, its hash, or the editor's search. */
function HistorySheet({ children }: { children: ReactNode }) {
    const router = useRouter({ warn: false });
    const history = router?.history;
    const [open, setOpen] = useState(false);

    useEffect(() => history?.subscribe(({ location }) => {
        setOpen("poArchive" in location.state && location.state.poArchive === location.href);
    }), [history]);

    function changeOpen(next: boolean) {
        setOpen(next);
        if (!history) return;
        const { href, state } = history.location;
        if (next) {
            history.push(href, { ...state, poArchive: href }, { ignoreBlocker: true });
        } else if ("poArchive" in state && state.poArchive === href) {
            history.back();
        }
    }
    return <Sheet open={open} onOpenChange={changeOpen}>{children}</Sheet>;
}

export function PoHistoryCard({ version, identity, children, ...source }: HistoryContext & HistorySource & { children?: ReactNode }) {
    const hasArchive = source.total > previewSize;
    const preview = (
        <Card className="@container gap-0 overflow-hidden py-0 shadow-none">
            <CardHeader className="flex min-h-14 flex-row items-center justify-between gap-1 border-b border-muted px-3 md:px-5 [.border-b]:pb-0">
                <div className="flex flex-col @min-[28rem]:flex-row @min-[28rem]:items-center">
                    <CardTitle className="text-base md:text-lg"><h2>Riwayat</h2></CardTitle>
                    {version !== undefined && <span className="text-xs text-muted-foreground @min-[28rem]:ml-3 @min-[28rem]:border-l @min-[28rem]:pl-3">Versi data {version}</span>}
                </div>
                {hasArchive && <SheetTrigger asChild>
                    <Button type="button" variant="ghost" className="h-11 px-1 text-xs text-primary @min-[28rem]:text-sm">Lihat semua riwayat <ArrowRight aria-hidden /></Button>
                </SheetTrigger>}
            </CardHeader>
            {children && <div className="px-4 py-4 text-sm text-muted-foreground md:px-5">{children}</div>}
            {source.total > 0 && <PoHistoryList rows={source.rows(0, previewSize)} />}
        </Card>
    );
    if (!hasArchive) return preview;
    return (
        <HistorySheet>
            {preview}
            <SheetContent closeLabel="Tutup riwayat" className="w-full gap-0 overflow-hidden bg-card sm:max-w-none md:max-w-[40rem] [&>button]:top-3 [&>button]:right-3 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center">
                <SheetHeader className="shrink-0 border-b pr-16 md:pl-5">
                    <SheetTitle className="text-lg">Riwayat PO</SheetTitle>
                    <SheetDescription className="text-xs [overflow-wrap:anywhere]">{identity ?? "Semua aktivitas PO"}</SheetDescription>
                </SheetHeader>
                <HistoryArchive {...source} />
            </SheetContent>
        </HistorySheet>
    );
}
