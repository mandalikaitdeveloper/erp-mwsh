import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { FilePenLine } from "lucide-react";
import { Controller, useForm, type UseFormReturn } from "react-hook-form";
import { QC_HOLD_ACTION_TEXT_MAX_LENGTH } from "@erp/shared/qc/incoming/incoming-hold-action.schema";
import { QC_HOLD_ACTION_FIELDS, type QCHoldActionFieldDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Textarea } from "@/components/ui/textarea";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { showQCApiError } from "@/features/qc/qc-form";
import { qty } from "@/features/qc/qc-format";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { cn, formatNumber } from "@/lib/utils";
import { HOLD_ACTION_LABEL, HoldActionFormSchema, holdActionValues, isHoldActionUnchanged, toHoldActionTexts, type HoldActionFormValues } from "../incoming-hold-action-form.schema";
import type { HoldActionSession, IncomingHoldAction } from "../use.incoming-hold-action";
import { useReturnFocusToPage } from "../use.return-focus";
import { LotSaveActions } from "./lot-dialog-frame";

const CONCLUSION_HINT = "Bila kosong, BA mencetak catatan pemeriksaan.";
const fieldOf = (path: string): QCHoldActionFieldDTO | null => QC_HOLD_ACTION_FIELDS.find((field) => field === path) ?? null;

type HoldActionFieldProps = {
  form: UseFormReturn<HoldActionFormValues>;
  name: QCHoldActionFieldDTO;
  readOnly: boolean;
  /** The stored text, when it changed after the opening (AB3). */
  stored?: string;
};

/**
 * One text. `TextareaForm` always sets `maxlength`, and then a browser cuts a long paste without a word. This field keeps the whole
 * text, and the save shows the message (ui.md → U5, AC14).
 */
function HoldActionField({ form, name, readOnly, stored }: HoldActionFieldProps) {
  const id = `hold-action-${name}`;
  const hint = name === "conclusion" ? CONCLUSION_HINT : undefined;
  return (
    <Controller control={form.control} name={name} render={({ field: { value, onChange, ...field }, fieldState: { error } }) => {
      // The bound counts the trimmed text, as the server does (BR11).
      const length = (value ?? "").trim().length;
      const notes = [hint && `${id}-hint`, stored !== undefined && `${id}-stored`, error?.message && `${id}-error`].filter(Boolean).join(" ");
      return (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">{HOLD_ACTION_LABEL[name]}</label>
          <Textarea {...field} id={id} value={value ?? ""} readOnly={readOnly} aria-invalid={error ? true : undefined} aria-describedby={notes || undefined}
            className={cn("min-h-20 text-sm shadow-none", readOnly && "bg-muted")}
            onChange={(event) => {
              onChange(event);
              // "Belum ada perubahan" and a refusal were about the text before this change.
              form.clearErrors("root");
            }} />
          <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
            <span id={hint && `${id}-hint`}>{hint}</span>
            <span className={cn("shrink-0 tabular-nums", length > QC_HOLD_ACTION_TEXT_MAX_LENGTH && "text-destructive")}>
              {formatNumber(length)}/{formatNumber(QC_HOLD_ACTION_TEXT_MAX_LENGTH)}
            </span>
          </div>
          {error?.message && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error.message}</p>}
          {stored !== undefined && <p id={`${id}-stored`} className="whitespace-pre-wrap break-words text-xs text-warning">Tersimpan: {stored}</p>}
        </div>
      );
    }} />
  );
}

type HoldActionDialogProps = { holdAction: IncomingHoldAction; session: HoldActionSession };

/** "Isi Berita Acara": the four texts of one HOLD (form-templates BR1, BR5). HoldActionProvider mounts it while it is open. */
export function HoldActionDialog({ holdAction, session }: HoldActionDialogProps) {
  const { command, uncertain } = holdAction;
  const { hold, opened, stored, problem, reading, readFailed } = session;
  // A kept attempt shows the texts that it sent (DS-M07).
  const form = useForm<HoldActionFormValues>({
    resolver: zodResolver(HoldActionFormSchema), defaultValues: holdActionValues(command.attempt?.payload ?? opened), shouldFocusError: false,
  });
  const returnFocus = useReturnFocusToPage(true);
  const leave = useLeaveUnknownSave(uncertain, holdAction.close);
  const busy = command.isSaving;
  const ended = problem?.kind === "ended";
  const [actions, focusFirstError] = useFocusFirstError<HTMLDivElement>(uncertain || busy);

  useQCRefusal(holdAction, (error) => {
    if (!holdAction.refused(error)) showQCApiError(error, form.setError, fieldOf);
    focusFirstError();
  });
  // The read after a refusal can replace the message or the button that has the focus. A field that the user went on with keeps it.
  useEffect(() => {
    const focused = document.activeElement;
    if (problem && (focused === document.body || focused?.getAttribute("role") === "dialog")) focusFirstError();
  }, [problem, readFailed, focusFirstError]);

  const submit = form.handleSubmit(async (values) => {
    const texts = toHoldActionTexts(values);
    if (isHoldActionUnchanged(texts, stored.texts)) {
      form.setError("root", { type: "validate", message: "Belum ada perubahan" });
      return focusFirstError();
    }
    await holdAction.save(texts);
  }, focusFirstError);

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) leave.requestClose(); }}>
        {/* A click outside keeps up to 8.000 typed characters (ui.md → U4). */}
        <DialogContent className="sm:max-w-xl" onCloseAutoFocus={returnFocus} onInteractOutside={(event) => event.preventDefault()}>
          <QCDialogHeader icon={FilePenLine} title={`Isi Berita Acara ${hold.ba_number}`} description={`${hold.item_name} · ${hold.lot_code} · HOLD ${qty(hold.held_qty, hold.uom)}`} />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
            {uncertain && <QCCommandNotice command={command} subject="isi Berita Acara" onCheck={() => void holdAction.check()} />}
            {QC_HOLD_ACTION_FIELDS.map((name) => (
              <HoldActionField key={name} form={form} name={name} readOnly={busy || uncertain || ended}
                stored={stored.texts[name] === opened[name] ? undefined : stored.texts[name] ?? "Belum diisi"} />
            ))}
            {problem?.kind === "stale" && readFailed
              ? (
                <div data-form-error tabIndex={-1}>
                  <MutationOutcomeNotice description="Data lot berubah. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void holdAction.readAgain()} />
                </div>
              )
              : <QCFormError message={form.formState.errors.root?.message ?? problem?.message} />}
            <div ref={actions} className="flex justify-end gap-2 max-sm:[&>button]:h-11 max-sm:[&>button]:flex-1">
              {ended ? <Button type="button" variant="outline" size="sm" onClick={leave.requestClose}>Tutup</Button> : (
                <LotSaveActions saveLabel="Simpan" busy={busy} waiting={reading || readFailed} uncertain={uncertain} canResend={command.canResend}
                  onResend={() => void holdAction.resend()} onClose={leave.requestClose} />
              )}
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
