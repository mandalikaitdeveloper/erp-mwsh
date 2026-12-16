import { useEffect, useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSetAtom, useStore } from "jotai";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { notificationAtom } from "@/shared/store";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import { qcIncomingKeys } from "./incoming.queries";

export type LotCommand<TPayload> = {
  /** The Incoming of the page. */
  slug: string;
  /** Sends one attempt with `throwOnUnknownOutcome` (FS12). `isCurrent` is false after the session changed. */
  send: (slug: string, payload: TPayload, idempotencyKey: string, isCurrent: () => boolean) => Promise<ResponseQCIncomingDTO>;
  /** Refusals that the server gives only after its replay check: a resend with one of them did not commit. */
  postReplayCodes: readonly string[];
  /** Refusals that end the key of an unchanged payload. Default: IDEMPOTENCY_CONFLICT. */
  releaseCodes?: readonly string[];
  /** The toast of a save names the lot (DS-M01). */
  savedTitle: (payload: TPayload) => string;
  /** Other reads that the save changes. The Incoming and its lists refresh without it. */
  onCommit?: (client: QueryClient) => void;
};

/**
 * One write of a lot (count, correction, decision) that the Incoming page owns, so its key and payload outlive the
 * dialog that started it (FS10, FS12, L472). The key layer compares payloads as JSON: a payload with files also needs a
 * text value that names each file.
 */
export function useLotCommandRecovery<TPayload>({ slug, send, postReplayCodes, releaseCodes, savedTitle, onCommit }: LotCommand<TPayload>) {
  const slot = useCommandAttemptSlot<TPayload, QCSession, string>();
  const client = useQueryClient();
  const store = useStore();
  const session = useQCSession();
  const notify = useSetAtom(notificationAtom);
  const sent = useRef<TPayload | null>(null);
  const [saved, setSaved] = useState<"refreshing" | "failed" | null>(null);
  const sameSession = () => store.get(qcSessionAtom) === session;

  const command = useCommandOutcome<TPayload, ResponseQCIncomingDTO, QCSession, string>({
    slot,
    target: slug,
    readIdentity: () => store.get(qcSessionAtom),
    execute: (payload, key, isCurrent, target) => {
      sent.current = payload;
      return send(target, payload, key, isCurrent);
    },
    postReplayCodes,
    releaseCodes,
    refreshQueryKeys: [qcIncomingKeys.scopedDetail(slug, session.scope)],
    onCommit: () => {
      if (!sameSession()) return;
      if (sent.current !== null) notify({ title: savedTitle(sent.current), message: "" });
      setSaved("refreshing");
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      void client.invalidateQueries({ queryKey: qcIncomingKeys.detail(slug), refetchType: "none" });
      onCommit?.(client);
    },
    onRefreshResult: (fresh) => {
      if (sameSession()) setSaved(fresh ? null : "failed");
    },
  });

  // A new Incoming or session mounts a new page. A queued write cannot leave the retired slot.
  useEffect(() => () => {
    const attempt = slot.get();
    if (attempt) slot.release(attempt.key);
  }, [slot.get, slot.release]);

  return {
    command,
    /** A saved write whose refresh runs or failed. The page offers "Muat Ulang" for "failed". */
    saved,
    /** Call after a successful read of the Incoming, and when a 403 or 404 hides it. */
    clearSaved: () => setSaved(null),
    /** The page keeps the Incoming through a failed read while this is true. */
    pending: command.attempt !== null || saved !== null,
  };
}

export type LotCommandRecovery<TPayload> = ReturnType<typeof useLotCommandRecovery<TPayload>>;
