import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError } from "@/lib/api";

type QCCommandNoticeProps = {
  command: { canResend: boolean; isSaving: boolean; error: unknown };
  /** What the user sends again, for example "pembatalan". */
  subject: string;
  onCheck: () => void;
  /** On the page: opens the dialog of the attempt, which has "Kirim Ulang". */
  open?: { label: string; onClick: () => void };
};

/** DS-M07: the answer of a save was lost. The dialog of the save shows it, and the page while that dialog is closed. */
export function QCCommandNotice({ command, subject, onCheck, open }: QCCommandNoticeProps) {
  // A resend can get an answer that proves nothing about the first send, such as a stock opname. The user still reads it.
  const answer = command.error instanceof ApiClientError && command.error.status < 500 ? ` ${command.error.message}` : "";
  const text = command.canResend ? `Kirim ulang ${subject} yang sama untuk memastikan statusnya.` : "";
  return (
    <div className="flex flex-col gap-2">
      <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={`${text}${answer}`.trim() || undefined}
        actionLabel={command.canResend ? "Periksa Data" : "Periksa Akses"} onAction={onCheck} disabled={command.isSaving} />
      {open && <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" onClick={open.onClick}>{open.label}</Button>}
    </div>
  );
}

type QCSavedNoticeProps = { what: string; onReload: () => void };

/** The save is stored, but the page still shows the data from before it. */
export function QCSavedNotice({ what, onReload }: QCSavedNoticeProps) {
  return <MutationOutcomeNotice title={`${what} tersimpan. Data terbaru gagal dimuat.`} actionLabel="Muat Ulang" onAction={onReload} />;
}
