import { RefreshCw, AlertTriangle, RotateCw } from "lucide-react";
import { useAtomValue } from "jotai";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
    useFragranceSheetSync,
    useFragranceResyncAll,
    fragranceSheetSyncDisabledAtom,
} from "../sheet/use.sheet";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const STATE_LABEL: Record<string, string> = {
    queued: "Menunggu antrean",
    active: "Sinkronisasi berjalan",
    completed: "Selesai",
    failed: "Gagal",
    delayed: "Tertunda",
    "waiting-children": "Menunggu sub-job",
    prioritized: "Diprioritaskan",
    unknown: "Status tidak diketahui",
};

export function FragranceSheetSyncDrawer({ open, onOpenChange }: Props) {
    const { resyncFailed } = useFragranceSheetSync();
    const { start: resyncAll, progress, isRunning } = useFragranceResyncAll(open);
    const disabled = useAtomValue(fragranceSheetSyncDisabledAtom);

    const isFailed = progress?.state === "failed";
    // `polling` only gates the status query's enabled/refetch — it lags one render
    // behind the terminal state, so driving the button off it too can leave
    // "Sinkronisasi berjalan..." stuck after the job already finished/failed.
    // `isRunning` is derived straight from the freshest fetched state instead.
    const busy = resyncAll.isPending || isRunning;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-full sm:max-w-md">
                <SheetHeader>
                    <SheetTitle>Sinkronisasi Google Sheet</SheetTitle>
                    <SheetDescription>
                        Mutasi supplier fragrance otomatis tersinkron ke Google Sheet di
                        background. Gunakan tombol di bawah kalau sheet ter-drift atau ada job gagal.
                    </SheetDescription>
                </SheetHeader>

                <div className="flex flex-col gap-4 p-4">
                    {disabled && (
                        <Alert variant="destructive" className="border-destructive/25 bg-destructive/10">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription>
                                Sheet sync nonaktif di server. Hubungi admin untuk aktifkan.
                            </AlertDescription>
                        </Alert>
                    )}

                    {/* Full-sheet resync + progress */}
                    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
                        <div>
                            <p className="text-sm font-bold text-foreground">Sync ulang seluruh sheet</p>
                            <p className="text-xs text-muted-foreground">
                                Menulis ulang semua baris supplier fragrance aktif ke Google Sheet.
                            </p>
                        </div>

                        <Button
                            type="button"
                            variant="default"
                            size="sm"
                            disabled={disabled || resyncAll.isPending || busy}
                            onClick={() => resyncAll.mutate()}
                            className="font-bold"
                        >
                            <RotateCw
                                className={`h-4 w-4 mr-2 ${resyncAll.isPending || busy ? "animate-spin" : ""}`}
                            />
                            {resyncAll.isPending
                                ? "Memulai..."
                                : busy
                                  ? "Sinkronisasi berjalan..."
                                  : isFailed
                                    ? "Coba lagi"
                                    : "Sync ulang seluruh sheet"}
                        </Button>

                        {progress && (
                            <div className="flex flex-col gap-1.5">
                                <Progress value={progress.percent} />
                                <div className="flex items-center justify-between text-xs">
                                    <span
                                        className={`font-bold ${isFailed ? "text-destructive" : "text-muted-foreground"}`}
                                    >
                                        {STATE_LABEL[progress.state] ?? progress.state}
                                    </span>
                                    <span className="font-mono text-muted-foreground">
                                        {progress.synced}/{progress.total} ({progress.percent.toFixed(1)}%)
                                    </span>
                                </div>
                                {isFailed && (
                                    <p className="text-xs text-destructive">
                                        Sinkronisasi gagal sebelum selesai. Klik "Coba lagi" untuk mengulang.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Retry only the failed rows */}
                    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
                        <div>
                            <p className="text-sm font-bold text-foreground">Resync kegagalan</p>
                            <p className="text-xs text-muted-foreground">
                                Antre ulang hanya baris yang sebelumnya gagal tersinkron.
                            </p>
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={disabled || resyncFailed.isPending}
                            onClick={() => resyncFailed.mutate()}
                            className="font-bold"
                        >
                            <RefreshCw className={`h-4 w-4 mr-2 ${resyncFailed.isPending ? "animate-spin" : ""}`} />
                            {resyncFailed.isPending ? "Mengenqueue..." : "Resync semua kegagalan"}
                        </Button>

                        {resyncFailed.data && (
                            <p className="text-sm text-muted-foreground">
                                Hasil terakhir:{" "}
                                <span className="font-mono font-bold text-foreground">
                                    {resyncFailed.data.enqueued}
                                </span>{" "}
                                dari{" "}
                                <span className="font-mono font-bold text-foreground">
                                    {resyncFailed.data.total}
                                </span>{" "}
                                job dienqueue ulang.
                            </p>
                        )}
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}
