import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import { NotebookPen } from "lucide-react";
import { RM_NOTE_MAX_LENGTH, RequestRmNoteSaveSchema, type ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { useFormRmNote } from "../use.rm-note";
import { formatNoteTime } from "./rm-note-format";

// The form edits only the text; month, year, and version come from the row (FF01: one shared schema).
const noteFormSchema = RequestRmNoteSaveSchema.pick({ text: true });
type NoteFormValues = { text: string };

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rmSlug: string;
    rmName: string;
    rmCode: string | null;
    period: { month: number; year: number };
    note: ResponseRmNoteDTO | null;
}

// Dialog "Catatan RM": docs/modules/forecast/rm-notes/ui.md. One field, so a dialog (DS-F04).
export function RmNoteDialog({ open, onOpenChange, rmSlug, rmName, rmCode, period, note }: Props) {
    const save = useFormRmNote(rmSlug);
    const setError = useSetAtom(errorAtom);
    const form = useForm<NoteFormValues>({ resolver: zodResolver(noteFormSchema), defaultValues: { text: note?.text ?? "" } });
    // Reset only when the dialog opens: a 409 reloads the row, and the user's text must stay (BR5).
    useEffect(() => {
        if (open) form.reset({ text: note?.text ?? "" });
    }, [open]);

    const submit = form.handleSubmit(async ({ text }) => {
        try {
            await save.mutateAsync({ month: period.month, year: period.year, text, version: note?.version ?? 0 });
            onOpenChange(false);
        } catch (cause) {
            // 409: the hook shows the reload toast and reloads the row; the dialog stays open.
            if (cause instanceof ApiClientError && cause.status === 409) return;
            // FF06: 400/422 details go to the field; any other error goes to the error toast.
            if (handleApiFormError(cause, form.setError, { mapPath: () => "text" })) return;
            setError({ message: cause instanceof Error ? cause.message : "Gagal menyimpan catatan. Coba lagi." });
        }
    });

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
            <Form methods={form} onSubmit={(event) => void submit(event)} className="space-y-5">
                <div className="space-y-2">
                    <TextareaForm
                        name="text"
                        control={form.control}
                        label="Catatan"
                        maxLength={RM_NOTE_MAX_LENGTH}
                        rows={5}
                        error={form.formState.errors.text}
                        aria-invalid={form.formState.errors.text ? true : undefined}
                        aria-describedby="rm-note-help"
                        disabled={save.isPending}
                        className="max-h-64"
                    />
                    <p id="rm-note-help" className="text-xs text-muted-foreground">Kosongkan untuk menghapus catatan bulan ini.</p>
                    {note && <p className="text-[11px] text-muted-foreground">Terakhir diubah oleh {note.updated_by} · {formatNoteTime(note.updated_at)}</p>}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                    <Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button type="submit" disabled={save.isPending}>{save.isPending ? "Menyimpan…" : "Simpan"}</Button>
                </div>
            </Form>
        </DialogContent>
    </Dialog>;
}
