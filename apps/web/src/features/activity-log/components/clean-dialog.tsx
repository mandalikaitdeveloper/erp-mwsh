import { useEffect, useRef } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Form } from "@/components/ui/form";
import { InputForm } from "@/components/ui/form/input";
import { useActionCleanActivityLogs, useCleanStatus } from "../use.activity-log";
import type { RequestActivityLogDTO } from "../activity-log.schema";
import { RequestActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";
import { z } from "zod";

const PURGE_CONFIRM = "HAPUS SEMUA";
const DAY_PRESETS = [7, 30, 90, 180, 365];

type Props = {
    open: boolean;
    onClose: () => void;
};

const FormSchema = z.discriminatedUnion("mode", [
    RequestActivityLogSchema.options[0].extend({ confirm: z.string().optional() }),
    RequestActivityLogSchema.options[1].extend({
        days: z.number().optional(),
        confirm: z.string().optional(),
    }),
]).superRefine((val, ctx) => {
    if (val.mode === "olderThan") {
        if (typeof val.days !== "number" || val.days < 1) {
            ctx.addIssue({ code: "custom", message: "Minimal 1 hari", path: ["days"] });
        }
    } else {
        if (val.confirm !== PURGE_CONFIRM) {
            ctx.addIssue({ code: "custom", message: "Konfirmasi tidak cocok", path: ["confirm"] });
        }
    }
});
type FormDTO = z.infer<typeof FormSchema>;

export function CleanActivityLogDialog({ open, onClose }: Props) {
    const { mutate, isPending, jobId, resetJob } = useActionCleanActivityLogs();
    const { data: pollData } = useCleanStatus(jobId);
    
    const form = useForm<FormDTO>({
        resolver: zodResolver(FormSchema),
        defaultValues: {
            mode: "olderThan",
            days: 30,
            confirm: "",
        },
    });

    const mode = form.watch("mode");
    const days = form.watch("days") ?? 30;

    const jobState = pollData?.status;
    const deletedCount = pollData?.deleted ?? 0;
    const isProcessing = jobState === "waiting" || jobState === "active";
    const terminalHandled = useRef(false);

    useEffect(() => {
        if (!jobId || !jobState || terminalHandled.current) return;
        if (jobState === "completed" || jobState === "failed") {
            terminalHandled.current = true;
        }
    }, [jobId, jobState]);

    const close = () => {
        if (isProcessing) return; // Block close while processing
        form.reset({ mode: "olderThan", days: 30, confirm: "" });
        terminalHandled.current = false;
        resetJob();
        onClose();
    };

    const onSubmit = (data: FormDTO) => {
        terminalHandled.current = false;
        const payload: RequestActivityLogDTO = 
            data.mode === "all" ? { mode: "all" } : { mode: "olderThan", days: data.days as number };
        
        mutate(payload, {
            onError: (err) => handleApiFormError(err, form.setError),
        });
    };

    const isCompleted = jobState === "completed";

    return (
        <Dialog open={open} onOpenChange={(v) => !v && close()}>
            <DialogContent 
                className="max-w-md" 
                onInteractOutside={(e) => isProcessing && e.preventDefault()} 
                onEscapeKeyDown={(e) => isProcessing && e.preventDefault()}
            >
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Trash2 className="size-5 text-destructive" /> Bersihkan Log Aktivitas
                            </DialogTitle>
                            <DialogDescription>
                                Pembersihan berjalan asinkron di latar belakang. Pilih kriteria, lalu pantau
                                statusnya di sini.
                            </DialogDescription>
                        </DialogHeader>

                        {isCompleted ? (
                            <div className="rounded-md border border-success/25 bg-success/10 p-4 text-sm text-success">
                                Selesai — <strong>{deletedCount}</strong> log dihapus.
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
                                    <Button
                                        type="button"
                                        variant={mode === "olderThan" ? "default" : "outline"}
                                        onClick={() => form.setValue("mode", "olderThan")}
                                        className={cn("h-auto p-3 flex flex-col items-start gap-1", mode === "olderThan" ? "bg-primary/5 border-primary text-foreground hover:bg-primary/10" : "")}
                                    >
                                        <span className="block font-bold">Lebih lama dari</span>
                                        <span className="text-muted-foreground text-xs font-normal">Hapus log lawas</span>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant={mode === "all" ? "destructive" : "outline"}
                                        onClick={() => form.setValue("mode", "all")}
                                        className={cn("h-auto p-3 flex flex-col items-start gap-1", mode === "all" ? "bg-destructive/5 border-destructive text-destructive hover:bg-destructive/10" : "")}
                                    >
                                        <span className="block font-bold text-destructive">Semua log</span>
                                        <span className="text-muted-foreground text-xs font-normal">Purge total</span>
                                    </Button>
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
                                                    onClick={() => form.setValue("days", d)}
                                                    className="text-xs"
                                                >
                                                    {d} hari
                                                </Button>
                                            ))}
                                        </div>
                                        <Label
                                            htmlFor="clean-days"
                                            className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mt-2"
                                        >
                                            Atau jumlah hari kustom
                                        </Label>
                                        <InputForm
                                            control={form.control}
                                            name="days"
                                            type="number"
                                            min={1}
                                            className="h-9 w-32 text-xs"
                                            error={form.formState.errors.days}
                                        />
                                        <p className="text-xs text-muted-foreground mt-1">
                                            Menghapus log lebih lama dari <strong>{days > 0 ? days : "—"}</strong> hari.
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
                                        <InputForm
                                            control={form.control}
                                            name="confirm"
                                            placeholder={PURGE_CONFIRM}
                                            autoComplete="off"
                                            className="h-9 text-xs"
                                            error={form.formState.errors.confirm}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <DialogFooter className="mt-2">
                            <Button type="button" variant="ghost" onClick={close} disabled={isProcessing}>
                                {isCompleted ? "Tutup" : "Batal"}
                            </Button>
                            {!isCompleted ? (
                                <Button
                                    type="submit"
                                    variant={mode === "all" ? "destructive" : "default"}
                                    disabled={isPending || isProcessing}
                                >
                                    {(isPending || isProcessing) && (
                                        <Loader2 className="size-4 animate-spin mr-2" />
                                    )}
                                    {mode === "all" ? "Purge Semua" : "Bersihkan"}
                                </Button>
                            ) : null}
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
