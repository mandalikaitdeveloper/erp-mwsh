import type { Ref } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { decisionUncertainMessage } from "../incoming-errors";
import type { DecisionRefresh } from "../use.incoming-decision-refresh";

const refreshFailedText = "Rencana sampling terbaru gagal dimuat.";

type DecisionStatusNoticeProps = { canResend: boolean; busy: boolean; reload: () => Promise<boolean> };

/** DS-M07: the uncertain outcome of a decision, in the dialog and on the page. */
export function DecisionStatusNotice({ canResend, busy, reload }: DecisionStatusNoticeProps) {
  return <MutationOutcomeNotice title={decisionUncertainMessage}
    description={canResend ? "Kirim ulang keputusan yang sama untuk memastikan statusnya." : undefined}
    actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void reload()} disabled={busy} />;
}

type DecisionPlanAlertProps = {
  alertRef: Ref<HTMLDivElement>;
  warning: boolean;
  planChanged: boolean;
  /** The one refresh state of the dialog (use.incoming-decision-refresh.ts). */
  refresh: DecisionRefresh;
  /** A read other than a choice read runs; a choice read shows its busy lot lines instead (DS-M04). */
  refreshing: boolean;
  onAccept: () => void;
  onReload: () => void;
};

/**
 * The plan status of "Keputusan Kualitas" (ui.md → comparison, DS-M01). A changed plan shows the warning Alert; it offers
 * "Tampilkan Rencana Terbaru" only when every read answered (ready). A failed refresh shows its text and "Coba Lagi",
 * which runs the whole refresh again. "Simpan" never waits without a reason on screen (FU04).
 */
export function DecisionPlanAlert({ alertRef, warning, planChanged, refresh, refreshing, onAccept, onReload }: DecisionPlanAlertProps) {
  const failed = refresh === "failed";
  const wait = refreshing && <p role="status" className="text-xs text-muted-foreground">Memuat rencana sampling terbaru...</p>;
  if (warning) {
    return (
      <Alert variant="warning" tabIndex={-1} ref={alertRef}>
        {planChanged && <AlertTitle>Rencana sampling berubah</AlertTitle>}
        <AlertDescription>Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan.
          {failed && <p>{refreshFailedText}</p>}
          {wait}
          {(refresh === "ready" || failed) && (
            <Button type="button" size="sm" variant="outline" onClick={failed ? onReload : onAccept}>
              {failed ? "Coba Lagi" : "Tampilkan Rencana Terbaru"}
            </Button>
          )}
        </AlertDescription>
      </Alert>
    );
  }
  if (failed) return <MutationOutcomeNotice title={refreshFailedText} actionLabel="Coba Lagi" onAction={onReload} />;
  return wait || null;
}
