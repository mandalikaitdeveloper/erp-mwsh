import { zodResolver } from "@hookform/resolvers/zod";
import { RotateCcw } from "lucide-react";
import { useForm } from "react-hook-form";
import { RequestQCPenyerahanReverseSchema, type ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { useReturnFocusToPage } from "@/features/qc/incoming/use.return-focus";
import { showQCApiError } from "@/features/qc/qc-form";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { returnedText } from "../penyerahan-print";
import type { PenyerahanReverse } from "../use.penyerahan";

const ReasonSchema = RequestQCPenyerahanReverseSchema.pick({ reason: true });

type ReverseDialogProps = { document: ResponseQCPenyerahanDTO; reverse: PenyerahanReverse; onClose: () => void };

/** "Batalkan Penyerahan" (BR19). Mount it while it is open: after a lost answer it shows the sent reason again, read-only. */
export function ReverseDialog({ document, reverse, onClose }: ReverseDialogProps) {
  const { command, uncertain, check } = reverse;
  const form = useForm({ resolver: zodResolver(ReasonSchema), defaultValues: { reason: command.attempt?.payload.reason ?? "" } });
  const returnFocus = useReturnFocusToPage(true);
  const busy = command.isSaving;
  const { errors } = form.formState;
  const leave = useLeaveUnknownSave(uncertain, onClose);
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(uncertain || busy);
  useQCRefusal(reverse, (error) => {
    showQCApiError(error, form.setError, (path) => (path === "reason" ? "reason" : null));
    focusFirstError();
  });

  const finish = (sending: ReturnType<typeof command.resend>) => void sending.then(({ sent }) => { if (sent) onClose(); }, () => undefined);
  const save = form.handleSubmit(({ reason }) => finish(command.submit({ expected_version: document.version, reason })), focusFirstError);
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open && !busy) leave.requestClose(); }}>
        <DialogContent role="alertdialog" className="sm:max-w-md" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader icon={RotateCcw} title={`Batalkan Penyerahan ${document.handover_number}?`} description={document.status === "SENT" ? `${returnedText(document)} tetap di Gudang QC dan dapat diserahkan lagi.` : `${returnedText(document)} kembali ke Gudang QC.`} />
          <QCForm methods={form} onSubmit={save} className="flex flex-col gap-3">
            {uncertain && <QCCommandNotice command={command} subject="pembatalan" onCheck={() => void check()} />}
            <fieldset ref={fields} disabled={uncertain || busy} className="min-w-0">
              <TextareaForm name="reason" control={form.control} label="Alasan" maxLength={500} error={errors.reason} />
            </fieldset>
            {errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={errors.root.message} /></div>}
            <div className="flex justify-end gap-2 max-sm:[&>button]:h-11">
              {uncertain ? (
                <>
                  {command.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => finish(command.resend())}>Kirim Ulang</Button>}
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={leave.requestClose}>Tutup</Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>Batal</Button>
                  <Button type="submit" variant="destructive" size="sm" disabled={busy}>{busy ? "Memproses..." : "Batalkan Penyerahan"}</Button>
                </>
              )}
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
