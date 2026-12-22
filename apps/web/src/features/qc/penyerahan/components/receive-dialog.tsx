import { zodResolver } from "@hookform/resolvers/zod";
import { PackageCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { LotSaveActions } from "@/features/qc/incoming/components/lot-dialog-frame";
import { useReturnFocusToPage } from "@/features/qc/incoming/use.return-focus";
import { qty } from "@/features/qc/qc-format";
import { showQCApiError } from "@/features/qc/qc-form";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { receiveFormSchema, receiveResult, sentReceive, startReceive, toReceivePayload, type ReceiveValues } from "../penyerahan-receive.schema";
import type { PenyerahanReceive } from "../use.penyerahan";

type ReceiveDialogProps = { document: ResponseQCPenyerahanDTO; receive: PenyerahanReceive; onClose: () => void };

const fieldPath = (path: string) => {
  if (path === "reason") return "reason" as const;
  return /^items\.\d+\.received_qty$/.test(path) ? (path.replace("items", "lines").replace("received_qty", "qty") as `lines.${number}.qty`) : null;
};

/** "Terima" (final-decision BR38): what arrived of each lot. Mount it while it is open: after a lost answer it shows the sent values, read-only. */
export function ReceiveDialog({ document, receive, onClose }: ReceiveDialogProps) {
  const { command, uncertain, check } = receive;
  const lines = document.items ?? [];
  const form = useForm<ReceiveValues>({
    resolver: zodResolver(receiveFormSchema(document)),
    defaultValues: command.attempt ? sentReceive(command.attempt.payload) : startReceive(lines),
  });
  const returnFocus = useReturnFocusToPage(true);
  const busy = command.isSaving;
  const leave = useLeaveUnknownSave(uncertain, onClose);
  const { short, status } = receiveResult({ lines: form.watch("lines") }, lines);
  const { errors } = form.formState;
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(uncertain || busy);
  useQCRefusal(receive, (error) => {
    showQCApiError(error, form.setError, fieldPath);
    focusFirstError();
  });

  const finish = (sending: ReturnType<typeof command.resend>) => void sending.then(({ sent }) => { if (sent) onClose(); }, () => undefined);
  const save = form.handleSubmit((values) => finish(command.submit(toReceivePayload(values, document))), focusFirstError);
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open && !busy) leave.requestClose(); }}>
        <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader icon={PackageCheck} title={`Terima ${document.handover_number}`} description={`Isi jumlah yang benar-benar datang di ${document.destination_warehouse.name}. Isi 0 kalau tidak ada.`} />
          <QCForm methods={form} onSubmit={save} className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {uncertain && <QCCommandNotice command={command} subject="penerimaan" onCheck={() => void check()} />}
              <fieldset ref={fields} disabled={uncertain || busy} className="flex min-w-0 flex-col gap-2">
                {lines.map((line, index) => (
                  <div key={line.slug} role="group" aria-label={line.lot.lot_code} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 text-sm">
                      <p className="font-mono font-bold text-foreground">{line.lot.lot_code}</p>
                      <p className="break-words text-foreground">{line.rm.name}</p>
                      {line.fg && <p className="break-words text-xs text-muted-foreground">Menjadi FG: {line.fg.name}</p>}
                      <p className="text-xs tabular-nums text-muted-foreground">Dikirim QC {qty(line.qty, line.rm.uom)}</p>
                    </div>
                    <div className="sm:w-56 sm:shrink-0">
                      <InputForm name={`lines.${index}.qty`} control={form.control} label="Jumlah diterima" inputMode="decimal" autoComplete="off" className="text-right max-sm:h-11 max-sm:text-base"
                        suffix={line.rm.uom && <span className="text-xs text-muted-foreground">{line.rm.uom}</span>} />
                    </div>
                  </div>
                ))}
                {short && <TextareaForm name="reason" control={form.control} label="Alasan selisih" maxLength={500} error={errors.reason} />}
              </fieldset>
              {errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={errors.root.message} /></div>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">{short ? `Selisih ${short} kembali ke Gudang QC` : "Jumlah sesuai"}</p>
              <div className="flex flex-wrap gap-2 max-sm:[&>button]:h-11">
                <LotSaveActions saveLabel={status === "REJECTED" ? "Tolak Semua" : "Terima"} busy={busy} uncertain={uncertain} canResend={command.canResend}
                  onResend={() => finish(command.resend())} onClose={leave.requestClose} />
              </div>
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
