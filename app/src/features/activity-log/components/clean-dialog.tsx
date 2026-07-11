import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useCleanActivityLogs, useCleanStatus } from "../use.activity-log";
import type { RequestActivityLogDTO } from "../activity-log.schema";

type Props = { open: boolean; onClose: () => void };

type Mode = "olderThan" | "all";
const PURGE_CONFIRM = "HAPUS SEMUA";
const DAY_PRESETS = [7, 30] as const;

export function CleanActivityLogDialog({ open, onClose }: Props) {
    const setNotif = useSetAtom(notificationAtom);
    const setErr = useSetAtom(errorAtom);

    const { mutate, isPending, jobId, resetJob } = useCleanActivityLogs();
    const { data: status } = useCleanStatus(jobId);

    const [mode, setMode] = useState<Mode>("olderThan");
    const [days, setDays] = useState<number>(30);
    const [confirm, setConfirm] = useState("");
    const terminalHandled = useRef(false);

    const jobState = status?.status;
    const isProcessing = !!jobId && jobState !== "completed" && jobState !== "failed";

    // Surface terminal job states exactly once.
    useEffect(() => {
        if (!jobId || terminalHandled.current) return;
        if (jobState === "completed") {
            terminalHandled.current = true;
            setNotif({
                title: "Pembersihan Log",
                message: `${status?.deleted ?? 0} log aktivitas dihapus`,
            });
        } else if (jobState === "failed") {
            terminalHandled.current = true;
            setErr({ message: "Pembersihan log gagal diproses" });
        }
    }, [jobId, jobState, status?.deleted, setNotif, setErr]);

    const reset = () => {
        setMode("olderThan");
        setDays(30);
        setConfirm("");
        terminalHandled.current = false;
        resetJob();
    };

    const close = () => {
        reset();
        onClose();
    };

    const purgeReady = mode === "all" && confirm.trim() === PURGE_CONFIRM;
    const olderThanReady = mode === "olderThan" && Number.isInteger(days) && days >= 1;
    const canSubmit = !isPending && !isProcessing && (mode === "all" ? purgeReady : olderThanReady);

    const submit = () => {
        if (!canSubmit) return;
        terminalHandled.current = false;
        const body: RequestActivityLogDTO =
            mode === "all" ? { mode: "all" } : { mode: "olderThan", days };
        mutate(body);
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && close()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Trash2 className="size-5 text-destructive" /> Bersihkan Log Aktivitas
                    </DialogTitle>
                    <DialogDescription>
                        Pembersihan berjalan asinkron di latar belakang. Pilih kriteria, lalu pantau
                        statusnya di sini.
                    </DialogDescription>
                </DialogHeader>

                {jobState === "completed" ? (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
                        Selesai — <strong>{status?.deleted ?? 0}</strong> log dihapus.
                    </div>
                ) : isProcessing ? (
                    <div className="flex items-center gap-3 rounded-md border border-border bg-muted/40 p-4 text-sm">
                        <Loader2 className="size-4 animate-spin text-primary" />
                        <span>
                            Memproses pembersihan… <span className="text-muted-foreground">({jobState ?? "waiting"})</span>
                        </span>
                    </div>
                ) : (
                    <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setMode("olderThan")}
                                className={cn(
                                    "rounded-md border p-3 text-left text-xs transition-colors",
                                    mode === "olderThan"
                                        ? "border-primary bg-primary/5"
                                        : "border-border hover:bg-muted/50",
                                )}
                            >
                                <span className="block font-bold">Lebih lama dari</span>
                                <span className="text-muted-foreground">Hapus log lawas</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode("all")}
                                className={cn(
                                    "rounded-md border p-3 text-left text-xs transition-colors",
                                    mode === "all"
                                        ? "border-destructive bg-destructive/5"
                                        : "border-border hover:bg-muted/50",
                                )}
                            >
                                <span className="block font-bold text-destructive">Semua log</span>
                                <span className="text-muted-foreground">Purge total</span>
                            </button>
                        </div>

                        {mode === "olderThan" ? (
                            <div className="flex flex-col gap-2">
                                <div className="flex gap-2">
                                    {DAY_PRESETS.map((d) => (
                                        <Button
                                            key={d}
                                            type="button"
                                            size="sm"
                                            variant={days === d ? "default" : "outline"}
                                            onClick={() => setDays(d)}
                                            className="text-xs"
                                        >
                                            {d} hari
                                        </Button>
                                    ))}
                                </div>
                                <Label
                                    htmlFor="clean-days"
                                    className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                                >
                                    Atau jumlah hari kustom
                                </Label>
                                <Input
                                    id="clean-days"
                                    type="number"
                                    min={1}
                                    value={Number.isNaN(days) ? "" : days}
                                    onChange={(e) => setDays(e.target.valueAsNumber)}
                                    className="h-9 w-32 text-xs"
                                />
                                <p className="text-xs text-muted-foreground">
                                    Menghapus log lebih lama dari <strong>{olderThanReady ? days : "—"}</strong> hari.
                                </p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                <div className="flex items-start gap-2 rounded-md border border-destructive/20 bg-destructive/5 p-3 text-xs">
                                    <AlertTriangle className="size-4 shrink-0 text-destructive" />
                                    <span>
                                        Ini menghapus <strong>SEMUA</strong> log aktivitas secara permanen.
                                        Ketik <strong className="font-mono">{PURGE_CONFIRM}</strong> untuk
                                        konfirmasi.
                                    </span>
                                </div>
                                <Input
                                    value={confirm}
                                    onChange={(e) => setConfirm(e.target.value)}
                                    placeholder={PURGE_CONFIRM}
                                    autoComplete="off"
                                    className="h-9 text-xs"
                                />
                            </div>
                        )}
                    </div>
                )}

                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={close}>
                        {jobState === "completed" ? "Tutup" : "Batal"}
                    </Button>
                    {jobState !== "completed" ? (
                        <Button
                            type="button"
                            variant={mode === "all" ? "destructive" : "default"}
                            onClick={submit}
                            disabled={!canSubmit}
                        >
                            {(isPending || isProcessing) && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            {mode === "all" ? "Purge Semua" : "Bersihkan"}
                        </Button>
                    ) : null}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
