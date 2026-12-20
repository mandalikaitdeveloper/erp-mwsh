import { useEffect, useRef, useState } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useSetAtom, useStore } from "jotai";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { qcSessionAtom, useQCSession, type QCSession } from "./use.qc-session";

export type QCCommandOptions<TPayload, TResponse> = {
  /** What the attempt is for, for example the Incoming of the page. */
  target: string;
  /** Sends one attempt with `throwOnUnknownOutcome` (FS12). `isCurrent` is false after the session changed. */
  send: (payload: TPayload, idempotencyKey: string, isCurrent: () => boolean, target: string) => Promise<TResponse>;
  /** Refusals that the server gives only after its replay check: a resend with one of them did not commit. */
  postReplayCodes: readonly string[];
  /** Refusals that end the key of an unchanged payload. Default: IDEMPOTENCY_CONFLICT. */
  releaseCodes?: readonly string[];
  /** The exact reads of the page that must show the save. Without them the save has no refresh state. */
  refreshQueryKeys?: readonly QueryKey[];
  /** The toast of a save (DS-M01). Null: the caller tells it, for example after the last of several files. */
  savedTitle: (response: TResponse, payload: TPayload) => string | null;
  /** Other reads that the save changes. */
  onCommit?: (client: QueryClient) => void;
};

/**
 * One QC write that a page owns, so its key and payload outlive the dialog that started it (FS10, FS12, L472). Call it in
 * the page, not in the dialog. The key layer compares payloads as JSON: a payload with files also needs a text value that
 * names each file.
 */
export function useQCCommand<TPayload, TResponse>({ target, send, postReplayCodes, releaseCodes, refreshQueryKeys, savedTitle, onCommit }: QCCommandOptions<TPayload, TResponse>) {
  const slot = useCommandAttemptSlot<TPayload, QCSession, string>();
  const client = useQueryClient();
  const store = useStore();
  const session = useQCSession();
  const notify = useSetAtom(notificationAtom);
  const committed = useRef<string | null>(null);
  const [saved, setSaved] = useState<"refreshing" | "failed" | null>(null);
  const sameSession = () => store.get(qcSessionAtom) === session;

  const command = useCommandOutcome<TPayload, TResponse, QCSession, string>({
    slot,
    target,
    readIdentity: () => store.get(qcSessionAtom),
    execute: async (payload, key, isCurrent, sentTo) => {
      const response = await send(payload, key, isCurrent, sentTo);
      committed.current = savedTitle(response, payload);
      return response;
    },
    postReplayCodes,
    releaseCodes,
    refreshQueryKeys,
    onCommit: () => {
      if (!sameSession()) return;
      if (committed.current !== null) notify({ title: committed.current, message: "" });
      setSaved("refreshing");
      onCommit?.(client);
    },
    onRefreshResult: (fresh) => {
      if (sameSession()) setSaved(fresh ? null : "failed");
    },
  });

  // A new page, target, or session mounts a new owner. A queued write cannot leave the retired slot.
  useEffect(() => () => {
    const attempt = slot.get();
    if (attempt) slot.release(attempt.key);
  }, [slot.get, slot.release]);

  const clearSaved = () => setSaved(null);
  return {
    command,
    /** A saved write whose refresh runs or failed. The page offers "Muat Ulang" for "failed". */
    saved,
    /** Call after a successful read of the page, and when a 403 or 404 hides it. */
    clearSaved,
    /** The page keeps its data through a failed read while this is true. */
    pending: command.attempt !== null || saved !== null,
    /** The result of the last save is not known (DS-M07). */
    uncertain: command.attempt?.replay ?? false,
    /** "Periksa Data" and "Muat Ulang": reads the targets again. */
    check: async (): Promise<void> => {
      if (await command.checkData()) clearSaved();
    },
  };
}
export type QCCommand<TPayload, TResponse> = ReturnType<typeof useQCCommand<TPayload, TResponse>>;

/** Shows each confirmed refusal of the command once, then lets its attempt go (FS12). Call it where the form is mounted. */
export function useQCRefusal<TPayload, TResponse>({ command }: Pick<QCCommand<TPayload, TResponse>, "command">, show: (error: ApiClientError, payload: TPayload) => void) {
  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (refusal && command.acknowledge(refusal.key)) show(refusal.error, refusal.attempt.payload);
  });
}
