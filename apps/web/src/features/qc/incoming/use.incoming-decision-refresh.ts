import { useRef, useState } from "react";
import type { FetchStatus } from "@tanstack/react-query";
import { isSamplingVersionGone } from "./incoming-decision-plans";

/**
 * The one refresh state of "Keputusan Kualitas" (BR14, ui.md → comparison). idle: the dialog is closed. loading: the
 * refresh cycle, the detail read, a chosen version read, or a choice read has not answered; a read paused offline has not
 * answered either. failed: the cycle, the detail read, or a chosen version read failed for a moment. ready: every read
 * answered. "Simpan" and "Tampilkan Rencana Terbaru" are enabled only in ready.
 */
export type DecisionRefresh = "idle" | "loading" | "failed" | "ready";
/** The detail read of the page: running (also paused offline), failed, or answered. */
export type DetailRead = "loading" | "failed" | "ready";
/** The refresh cycle that the dialog started: running, failed, or settled (no cycle runs). */
type Cycle = "running" | "failed" | "settled";
type ReadState = { fetchStatus: FetchStatus; isError: boolean; error: unknown };
type VersionRead = ReadState & { refetch: () => Promise<{ isSuccess: boolean; error: unknown }> };

export type DecisionRefreshInput = {
  open: boolean;
  cycle: Cycle;
  detail: DetailRead;
  /** The read of each chosen version that the dialog keeps mounted. */
  reads: readonly ReadState[];
  /** A choice read runs: its plans belong to the snapshot that started it (BR13). */
  choosing: boolean;
};

// AC18: a version that left PUBLISHED is an answer, not a failure.
const failedForAMoment = (read: ReadState) => read.isError && !isSamplingVersionGone(read.error);
// A paused read has the fetch status "paused": it has not answered.
const running = (read: ReadState) => read.fetchStatus !== "idle";

/** The state of every input together: a running read comes before a failed one, so a retry shows its wait. */
export function decisionRefreshState({ open, cycle, detail, reads, choosing }: DecisionRefreshInput): DecisionRefresh {
  if (!open) return "idle";
  if (cycle === "running" || detail === "loading" || choosing || reads.some(running)) return "loading";
  if (cycle === "failed" || detail === "failed" || reads.some(failedForAMoment)) return "failed";
  return "ready";
}

type RefreshOptions = Omit<DecisionRefreshInput, "cycle" | "reads"> & { reads: readonly VersionRead[] };

/**
 * BR14: a reload from the dialog reads the detail and each chosen version together, in one cycle. The cycle waits for
 * the promise of the detail read and for each version read. It fails when the detail read fails or a version read fails
 * for a moment; "Coba Lagi" starts the whole cycle again. A reload that the dialog did not start (a background read)
 * counts through the read states.
 */
export function useDecisionRefresh({ open, detail, reads, choosing }: RefreshOptions) {
  const [cycle, setCycle] = useState<Cycle>("settled");
  const run = useRef(0);
  async function start(detailRead: Promise<boolean>): Promise<boolean> {
    const current = ++run.current;
    setCycle("running");
    const [fresh, ...answers] = await Promise.all([detailRead.catch(() => false), ...reads.map(read => read.refetch())]);
    const answered = fresh && answers.every(answer => answer.isSuccess || isSamplingVersionGone(answer.error));
    if (current === run.current) setCycle(answered ? "settled" : "failed");
    return fresh;
  }
  function reset() {
    run.current += 1;
    setCycle("settled");
  }
  const state = decisionRefreshState({ open, cycle, detail, reads, choosing });
  // DS-M04: a choice read shows its busy lot lines; only the other reads show the wait line of the refresh.
  const refreshing = decisionRefreshState({ open, cycle, detail, reads, choosing: false }) === "loading";
  return { state, refreshing, start, reset };
}
