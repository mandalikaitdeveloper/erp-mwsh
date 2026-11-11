import { useEffect, useState } from "react";
import { NotebookPen } from "lucide-react";
import { RM_NOTE_MAX_LENGTH, type ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { useFormRmNote } from "../use.rm-note";
import { formatNoteTime } from "./rm-note-format";

// Dialog "Catatan RM": docs/modules/forecast/rm-notes/ui.md. One field, so a dialog (DS-F04).
export function RmNoteDialog({ open, onOpenChange, rmSlug, rmName, rmCode, period, note }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rmSlug: string;
    rmName: string;
    rmCode: string | null;
    period: { month: number; year: number };
    note: ResponseRmNoteDTO | null;
}) {
    const save = useFormRmNote(rmSlug);
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    // Reset only when the dialog opens: a 409 reloads the row, and the user's text must stay (BR5).
    useEffect(() => {
        if (open) { setText(note?.text ?? ""); setError(""); }
    }, [open]);

    const submit = async () => {
        if (save.isPending) return;
        setError("");
        try {
            await save.mutateAsync({ month: period.month, year: period.year, text, version: note?.version ?? 0 });
            onOpenChange(false);
        } catch (cause) {
            const status = (cause as { status?: number }).status;
            // 409: the hook shows the reload toast and reloads the row; the dialog stays open.
            if (status !== 409) setError(cause instanceof Error ? cause.message : "Gagal menyimpan catatan. Coba lagi.");
        }
    };

    return <Dialog open={open} onOpenChange={(next) => { if (!save.isPending) onOpenChange(next); }}>
        <DialogContent className="max-w-lg gap-5">
            <DialogHeader className="flex flex-row items-start gap-3">
                <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><NotebookPen className="size-5 text-primary" /></div>
                <div className="min-w-0 space-y-1">
                    <DialogTitle className="text-base font-bold text-foreground">Catatan RM</DialogTitle>
                    <DialogDescription className="text-sm">{rmName} · Periode {formatForecastPeriod(period.month, period.year)}</DialogDescription>
                    <p className="text-[9px] text-muted-foreground">{rmCode ?? "Tanpa kode"}</p>
                </div>
            </DialogHeader>
            <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
                <div className="space-y-2">
                    <Label htmlFor="rm-note-text" className="text-[10px] font-extrabold uppercase text-muted-foreground">Catatan</Label>
                    <Textarea
                        id="rm-note-text"
                        value={text}
                        maxLength={RM_NOTE_MAX_LENGTH}
                        rows={5}
                        aria-invalid={error ? true : undefined}
                        aria-describedby="rm-note-help"
                        disabled={save.isPending}
                        onChange={(event) => setText(event.target.value)}
                        className="max-h-64 text-sm"
                    />
                    <div id="rm-note-help" className="flex items-start justify-between gap-3 text-xs text-muted-foreground">
                        <span>Kosongkan untuk menghapus catatan bulan ini.</span>
                        <span className="shrink-0 tabular-nums">{text.length}/{RM_NOTE_MAX_LENGTH}</span>
                    </div>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    {note && <p className="text-[11px] text-muted-foreground">Terakhir diubah oleh {note.updated_by} · {formatNoteTime(note.updated_at)}</p>}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                    <Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" disabled={save.isPending}>{save.isPending ? "Menyimpan…" : "Simpan"}</Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>;
}
