import { useRef, useState, type Ref } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { decisionUncertainMessage } from "../incoming-errors";
import { isSamplingVersionGone } from "../incoming-decision-plans";

/** The refresh of the detail and the chosen versions after a refusal (BR14): running, failed, or settled. */
export type PlanRefresh = "idle" | "running" | "failed";
type VersionRead = { refetch: () => Promise<{ isSuccess: boolean; error: unknown }> };

const refreshFailedText = "Rencana sampling terbaru gagal dimuat.";

/**
 * BR14: a reload reads the detail and each chosen version together. "Simpan" and the plan acceptance wait until each
 * answered with its data or, for a version, with a terminal refusal; any other answer offers "Coba Lagi". A read paused
 * offline has not answered, so the refresh keeps running.
 */
export function usePlanRefresh(reads: readonly VersionRead[]) {
  const [refresh, setRefresh] = useState<PlanRefresh>("idle");
  const run = useRef(0);
  async function start(detail: Promise<boolean>) {
    const current = ++run.current;
    setRefresh("running");
    const [fresh, ...answers] = await Promise.all([detail.catch(() => false), ...reads.map(read => read.refetch())]);
    const settled = fresh && answers.every(answer => answer.isSuccess || isSamplingVersionGone(answer.error));
    if (current === run.current) setRefresh(settled ? "idle" : "failed");
    return fresh;
  }
  function reset() {
    run.current += 1;
    setRefresh("idle");
  }
  return { refresh, start, reset };
}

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
  refresh: PlanRefresh;
  /** Every read answered and no choice read runs, so the dialog can take the plans of those reads. */
  plansReady: boolean;
  /** A read of a chosen version failed for a moment; only a version that left PUBLISHED is an answer. */
  readsFailed: boolean;
  onAccept: () => void;
  onReload: () => void;
};

/**
 * The plan status of "Keputusan Kualitas" (ui.md → comparison, DS-M01). A changed plan shows the warning Alert; it offers
 * "Tampilkan Rencana Terbaru" only after every read answered. A refresh after a refusal that changed no plan shows its own
 * load and failure, so "Simpan" never waits without a reason on screen (FU04).
 */
export function DecisionPlanAlert({ alertRef, warning, planChanged, refresh, plansReady, readsFailed, onAccept, onReload }: DecisionPlanAlertProps) {
  const failed = refresh === "failed" || readsFailed;
  if (warning) {
    return (
      <Alert variant="warning" tabIndex={-1} ref={alertRef}>
        {planChanged && <AlertTitle>Rencana sampling berubah</AlertTitle>}
        <AlertDescription>Lot atau rencana sampling berubah sejak dialog dibuka. Periksa data terbaru sebelum menyimpan.
          {failed && <p>{refreshFailedText}</p>}
          <Button type="button" size="sm" variant="outline" disabled={refresh === "running"} onClick={plansReady ? onAccept : onReload}>
            {plansReady ? "Tampilkan Rencana Terbaru" : failed ? "Coba Lagi" : "Muat Ulang"}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (refresh === "failed") return <MutationOutcomeNotice title={refreshFailedText} actionLabel="Coba Lagi" onAction={onReload} />;
  if (refresh === "running") return <p role="status" className="text-xs text-muted-foreground">Memuat rencana sampling terbaru...</p>;
  return null;
}
