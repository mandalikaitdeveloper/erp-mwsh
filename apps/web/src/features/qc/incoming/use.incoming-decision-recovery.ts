import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import { terminalIncomingError } from "./incoming-errors";
import { useIncomingDetail } from "./use.incoming";
import { useIncomingDecide } from "./use.incoming-decide";
import type { DetailRead } from "./use.incoming-decision-refresh";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

/** What the detail page gives "Keputusan Kualitas" to recover a refused or uncertain decision. */
export type DecisionRecovery = {
  command: ReturnType<typeof useIncomingDecide>;
  planChanged: boolean;
  /** The detail read of the page, also when the dialog did not start it. */
  detailRead: DetailRead;
  /** A 409 SAMPLING_PLAN_CHANGED: the page marks it and returns the promise of its detail read. */
  onPlanChanged: () => Promise<boolean>;
  /** Another 409, such as STALE_VERSION: the page keeps the dialog through its detail read and returns the promise of that read. */
  onRefused: () => Promise<boolean>;
  onAccept: () => void;
  reload: () => Promise<boolean>;
};

/**
 * The decision state of the Incoming detail page. The page owns it, so it outlives the dialog (L472): the attempt slot,
 * a changed plan, a refused decision, and a saved decision whose refresh failed. Each one keeps the detail through a
 * temporary read failure (503). A terminal read (403, 404) ends each one and hides the detail.
 */
export type PageRecovery = {
  /** Another recovery of the page runs, such as an uncertain receive (FS12-1): a failed read keeps the detail. */
  pending?: boolean;
  /** Called after each successful detail read of `reload`, so another recovery can learn its outcome. */
  onReloaded?: (incoming: ResponseQCIncomingDTO) => void;
};

export function useIncomingDecisionRecovery(slug: string, page: PageRecovery = {}) {
  const detail = useIncomingDetail(slug);
  const notify = useSetAtom(notificationAtom);
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [planChanged, setPlanChanged] = useState(false);
  // Acknowledge releases the slot of a refused decision, so this mark keeps its dialog until the dialog closes (L472).
  const [refused, setRefused] = useState(false);
  const [waitingForPlans, setWaitingForPlans] = useState(false);
  const [saved, setSaved] = useState<"refreshing" | "failed" | null>(null);
  const terminal = detail.isError && terminalIncomingError(detail.error);
  // A temporary retry failure cannot restore data hidden by an earlier access refusal.
  const [accessEnded, setAccessEnded] = useState(false);
  const hideDetail = terminal || (accessEnded && !detail.isSuccess);
  const command = useIncomingDecide(slug, fresh => setSaved(fresh ? null : "failed"), () => {
    notify({ title: "Keputusan tersimpan", message: "" });
    setSaved("refreshing");
  });

  useEffect(() => {
    if (hideDetail) {
      setAccessEnded(true);
      setDecisionOpen(false);
      setPlanChanged(false);
      setRefused(false);
      setSaved(null);
    } else if (detail.isSuccess) {
      setAccessEnded(false);
    }
  }, [hideDetail, detail.isSuccess, saved]);
  const reload = async () => {
    const result = await detail.refetch();
    if (result.isSuccess) {
      setSaved(null);
      page.onReloaded?.(result.data);
    }
    return result.isSuccess;
  };
  const planRefused = async () => {
    setPlanChanged(true);
    setWaitingForPlans(true);
    try { return await reload(); } finally { setWaitingForPlans(false); }
  };
  const decisionRefused = () => {
    setRefused(true);
    return reload();
  };
  const showDecision = (open: boolean) => {
    setDecisionOpen(open);
    if (!open) setRefused(false);
  };
  const recovery = Boolean(command.attempt || planChanged || refused || saved || page.pending);
  // BR14: the dialog waits for the read of planRefused in its refresh cycle. A read paused offline ("paused") has not answered.
  const detailRead: DetailRead = waitingForPlans || detail.fetchStatus !== "idle" ? "loading" : detail.isError ? "failed" : "ready";
  const decision: DecisionRecovery = { command, planChanged, detailRead, reload, onPlanChanged: planRefused,
    onRefused: decisionRefused, onAccept: () => setPlanChanged(false) };
  return {
    detail, command, decision, decisionOpen, showDecision, hideDetail, saved, reload,
    /** A failed read keeps the detail only while a recovery runs; a terminal read always hides it. */
    showDetail: !!detail.data && !hideDetail && (!detail.isError || recovery),
  };
}
