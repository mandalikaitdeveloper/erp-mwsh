import type { QueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { removeDraft } from "@/lib/draft-store";
import { qcDraftKey, type QCDraftForm } from "../use.qc-draft";
import { useQCCommand, type QCCommand } from "../use.qc-command";
import { useQCSession } from "../use.qc-session";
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
  /** The kept entries that the save ends, also when the page sends it again without its dialog (final-decision BR21). */
  draftOf: (payload: TPayload) => { form: QCDraftForm; lot: string } | null;
  /** Other reads that the save changes. The Incoming and its lists refresh without it. */
  onCommit?: (client: QueryClient) => void;
};
export type LotCommandRecovery<TPayload> = QCCommand<TPayload, ResponseQCIncomingDTO>;

/** One write of a lot (count, correction, decision) that the Incoming page owns. */
export function useLotCommandRecovery<TPayload>({ slug, send, postReplayCodes, releaseCodes, savedTitle, draftOf, onCommit }: LotCommand<TPayload>): LotCommandRecovery<TPayload> {
  const { scope } = useQCSession();
  const store = useStore();
  return useQCCommand<TPayload, ResponseQCIncomingDTO>({
    target: slug,
    send: async (payload, key, isCurrent, target) => {
      const account = store.get(currentUserAtom)?.id;
      const response = await send(target, payload, key, isCurrent);
      const draft = draftOf(payload);
      if (draft && account) void removeDraft(qcDraftKey(account, draft.form, draft.lot));
      return response;
    },
    postReplayCodes,
    releaseCodes,
    refreshQueryKeys: [qcIncomingKeys.scopedDetail(slug, scope)],
    savedTitle: (_response, payload) => savedTitle(payload),
    onCommit: (client) => {
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      void client.invalidateQueries({ queryKey: qcIncomingKeys.detail(slug), refetchType: "none" });
      onCommit?.(client);
    },
  });
}
