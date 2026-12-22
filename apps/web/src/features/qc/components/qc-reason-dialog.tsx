import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import { CircleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { CommandOutcomeResult } from "@/hooks/use-command-outcome";
import type { ApiClientError } from "@/lib/api";
import { StockReasonSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { applyQCIssues, showQCApiError } from "../qc-form";
import { useFocusFirstError } from "../use.focus-first-error";
import { useQCDialogSession } from "../use.qc-dialog-session";
import { LeaveUnknownSave, useLeaveUnknownSave } from "./leave-unknown-save";
import { QCCommandNotice } from "./qc-command-notice";
import { QCDialogHeader, QCForm, QCFormError } from "./qc-ui";

type ReasonValues = { reason: string; confirmed: boolean };
type Refusal = { key: string; error: ApiClientError };

/**
 * The page-owned attempt of a reason action (FS12, DS-M07): a `useQCCommand` of the page with its reason in the payload. Its key,
 * reason, and result outlive the dialog (L472). Pass `{ ...command, subject, submit }`.
 */
export type QCReasonRecovery = {
  command: {
    attempt: { payload: { reason: string } } | null;
    isSaving: boolean;
    canResend: boolean;
    error: unknown;
    firstSendFailure: Refusal | null;
    postReplayRejection: Refusal | null;
    acknowledge: (key: string) => boolean;
    resend: () => Promise<CommandOutcomeResult<unknown>>;
    /** Ends a key that no attempt holds, so a fresh open sends with a new key (FS10). */
    discard: () => boolean;
  };
  uncertain: boolean;
  /** Why a fresh send is not allowed now, shown at the action (DS-O03). An unknown attempt keeps "Kirim Ulang". */
  blocked?: string | null;
  /** "Periksa Data": reads the page again. A refusal also reads it, so the page shows the current state. */
  check: () => Promise<void>;
  /** What "Kirim Ulang" sends again, for example "pembalikan". */
  subject: string;
  /** Starts the attempt with the typed reason. */
  submit: (reason: string) => Promise<CommandOutcomeResult<unknown>>;
};

type QCReasonDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon?: LucideIcon;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  // A statement the officer must tick before the action runs (for example, goods came back physically).
  confirmation?: string;
} & (
  // onSubmit is a mutateAsync call; the hook owns the idempotency key and the 409 reload. Each open starts with an empty reason.
  | { onSubmit: (reason: string) => Promise<unknown>; recovery?: undefined }
  // The page owns the attempt: the dialog shows its kept reason read-only while the outcome is uncertain, and offers "Kirim Ulang".
  | { onSubmit?: undefined; recovery: QCReasonRecovery }
);

const reasonPath = (path: string) => (path === "reason" ? "reason" : null);

// One dialog for actions that need only a reason: cancel, reject, reverse, and corrections.
export function QCReasonDialog({ open, onOpenChange, icon = CircleAlert, title, description, confirmLabel, destructive = false, confirmation, onSubmit, recovery }: QCReasonDialogProps) {
  const confirmId = useId();
  const blockedId = useId();
  const form = useForm<ReasonValues>({ defaultValues: { reason: "", confirmed: false } });
  const startRequest = useQCDialogSession(open);
  const { isSubmitting, errors } = form.formState;
  const kept = recovery?.command.attempt?.payload.reason ?? null;
  const uncertain = recovery?.uncertain ?? false;
  const busy = recovery ? recovery.command.isSaving : isSubmitting;
  const blocked = uncertain ? null : recovery?.blocked ?? null;
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(uncertain || busy);
  const leave = useLeaveUnknownSave(uncertain, () => onOpenChange(false));

  // A kept attempt shows its own reason on each open (DS-M07); otherwise each open starts empty with a new key, also for the
  // same reason after a refusal (FS10). Allowed effect (FT05).
  useEffect(() => {
    if (!open) return;
    if (recovery && recovery.command.attempt === null && !recovery.command.isSaving) recovery.command.discard();
    form.reset({ reason: kept ?? "", confirmed: false });
  }, [open, form]);

  // The open dialog shows each confirmed refusal of the attempt once, then lets the attempt go (FS12).
  const refusal = open && recovery ? recovery.command.firstSendFailure ?? recovery.command.postReplayRejection : null;
  useEffect(() => {
    if (!refusal || !recovery?.command.acknowledge(refusal.key)) return;
    showQCApiError(refusal.error, form.setError, reasonPath);
    focusFirstError();
    void recovery.check();
  });

  // A late answer closes only the open that sent it: the page may show another dialog by then.
  const send = async (reason: string) => {
    const isCurrent = startRequest();
    if (recovery) {
      const result = await recovery.submit(reason).catch(() => null);
      if (result?.sent && isCurrent()) onOpenChange(false);
      return;
    }
    try {
      await onSubmit?.(reason);
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (!isCurrent()) return;
      showQCApiError(error, form.setError, reasonPath);
      focusFirstError();
    }
  };

  const resend = async () => {
    const isCurrent = startRequest();
    const result = await recovery?.command.resend().catch(() => null);
    if (result?.sent && isCurrent()) onOpenChange(false);
  };

  const submit = form.handleSubmit(async ({ reason, confirmed }) => {
    // Enter submits the form too.
    if (blocked) return;
    const parsed = StockReasonSchema.safeParse(reason);
    if (!parsed.success) {
      applyQCIssues(parsed.error.issues.map((issue) => ({ ...issue, path: ["reason"] })), form.setError, reasonPath);
      focusFirstError();
      return;
    }
    if (confirmation && !confirmed) {
      form.setError("confirmed", { type: "validate", message: "Centang konfirmasi sebelum melanjutkan" });
      focusFirstError();
      return;
    }
    await send(parsed.data);
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) leave.requestClose(); }}>
        <DialogContent role={destructive ? "alertdialog" : "dialog"} className="max-w-md">
          <QCDialogHeader icon={icon} title={title} description={description} />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
            <fieldset ref={fields} disabled={uncertain || busy} className="flex min-w-0 flex-col gap-3">
              <TextareaForm name="reason" control={form.control} label="Alasan" maxLength={500} error={errors.reason} />
              {confirmation && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id={confirmId}
                      checked={form.watch("confirmed")}
                      onCheckedChange={(checked) => {
                        // confirmed is not a registered field, so handleSubmit never clears its error.
                        form.setValue("confirmed", checked === true, { shouldValidate: false });
                        form.clearErrors("confirmed");
                      }}
                      aria-invalid={Boolean(errors.confirmed)}
                    />
                    <label htmlFor={confirmId} className="text-xs font-semibold text-foreground">
                      {confirmation}
                    </label>
                  </div>
                  {errors.confirmed?.message && <p role="alert" className="text-xs text-destructive">{errors.confirmed.message}</p>}
                </div>
              )}
            </fieldset>
            {errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={errors.root.message} /></div>}
            {recovery && uncertain && <QCCommandNotice command={recovery.command} subject={recovery.subject} onCheck={() => void recovery.check()} />}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {blocked && <span id={blockedId} className="text-xs text-muted-foreground">{blocked}</span>}
              <Button type="button" variant="outline" size="sm" onClick={leave.requestClose}>
                {uncertain ? "Tutup" : "Batal"}
              </Button>
              {uncertain ? recovery?.command.canResend && (
                <Button type="button" size="sm" disabled={busy} onClick={() => void resend()}>Kirim Ulang</Button>
              ) : (
                <Button type="submit" size="sm" variant={destructive ? "destructive" : "default"} disabled={busy || blocked !== null}
                  aria-describedby={blocked ? blockedId : undefined}>
                  {busy ? "Memproses..." : confirmLabel}
                </Button>
              )}
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
