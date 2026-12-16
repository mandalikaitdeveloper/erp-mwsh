import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import type { PenyerahanCreate } from "../use.penyerahan";

type HandOverNoticeProps = { create: PenyerahanCreate };

/** DS-M07: the answer of "Serahkan" was lost. It shows in the dialog, and on the page while the dialog is closed. */
export function HandOverNotice({ create: { command, check } }: HandOverNoticeProps) {
  return (
    <MutationOutcomeNotice title="Status penyimpanan belum pasti"
      description={command.canResend ? "Kirim ulang penyerahan yang sama untuk memastikan statusnya. Stok tidak bergerak dua kali." : "Periksa hasilnya di tab Riwayat."}
      actionLabel="Periksa Data" onAction={() => void check()} disabled={command.isSaving} />
  );
}
