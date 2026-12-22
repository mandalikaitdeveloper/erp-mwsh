import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ResponseQCHoldActionDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import type { CommandOutcomeResult } from "@/hooks/use-command-outcome";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { useQCSession } from "../use.qc-session";
import { isReceiptCorrected } from "./incoming-count-forms";
import { activeBaFiles, type BaHold } from "./incoming-decision-forms";
import { NO_HOLD_ACTION, type HoldActionTexts } from "./incoming-hold-action-form.schema";
import * as holdActionService from "./incoming-hold-action.service";
import { qcIncomingKeys } from "./incoming.queries";
import { useLotCommandRecovery } from "./use.lot-command-recovery";

/** One save of "Isi Berita Acara". `hold` names the endpoint and the toast; the body never has it. */
export type HoldActionCommand = HoldActionTexts & { hold: Pick<BaHold, "owner" | "slug" | "ba_number">; expected_lot_version: number };

// Refusals that the server gives only after its replay lookup: a resend with one of them did not commit (FS12, L305;
// form-templates api.md → Change request).
export const HOLD_ACTION_POST_REPLAY_CODES = ["STALE_VERSION", "QC_STATE_INVALID", "QC_HOLD_ACTION_LOCKED", "QC_HOLD_ACTION_UNCHANGED"] as const;
/** The HOLD takes no texts any more: a signed BA file is active (BR6), or the HOLD or its receipt was corrected (BR8). */
const ENDED_CODES = ["QC_HOLD_ACTION_LOCKED", "QC_STATE_INVALID"];
const STALE_MESSAGE = "Data lot berubah. Periksa isi terbaru, lalu simpan lagi.";

export type HoldActionSession = {
  hold: BaHold;
  /** The stored texts at the opening. */
  opened: ResponseQCHoldActionDTO;
  /**
   * The stored texts that the dialog compares with, and their lot version, which the save sends. Only the read after a stale
   * refusal replaces them: another refresh behind the dialog must not hide a change of another account (AB3).
   */
  stored: { version: number; texts: ResponseQCHoldActionDTO };
  problem: { kind: "stale" | "ended"; message: string } | null;
  /** The read after a refusal runs, or it failed. A save waits for it. */
  reading: boolean;
  readFailed: boolean;
};

/** The HOLD as a response shows it. `ended` says why it takes no texts any more, as the server would refuse them (BR6, BR8). */
function presentHold(incoming: ResponseQCIncomingDTO | undefined, holdSlug: string): { stored: HoldActionSession["stored"]; ended: string | null } | undefined {
  for (const lot of incoming?.items?.flatMap((item) => item.lots) ?? []) {
    const hold = [...lot.decisions, ...lot.counts].find(({ slug }) => slug === holdSlug);
    if (!hold) continue;
    const ended = isReceiptCorrected(lot) ? "Terima fisik lot ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."
      : hold.reversed ? "Hold ini sudah dikoreksi, jadi isi Berita Acara tidak bisa diubah."
      : activeBaFiles(hold).length > 0 ? "Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah."
      : null;
    return { stored: { version: lot.version, texts: hold.hold_action ?? NO_HOLD_ACTION }, ended };
  }
  return undefined;
}

/**
 * "Isi Berita Acara" of the Incoming page (form-templates BR1, BR5). The page owns the opening and the attempt, so a lost answer
 * outlives the dialog and every opener (FS10, FS12, L472).
 */
export function useIncomingHoldAction(slug: string) {
  const client = useQueryClient();
  const { scope } = useQCSession();
  const [shown, setShown] = useState(false);
  const [session, setSession] = useState<HoldActionSession | null>(null);
  // The lot version that each saved HOLD reached. The detail of the page shows the texts from before the save until its read answers.
  const [savedVersions, setSavedVersions] = useState<Readonly<Record<string, number>>>({});
  const recovery = useLotCommandRecovery<HoldActionCommand>({
    slug,
    send: (target, { hold, ...body }, idempotency_key, isCurrent) =>
      (hold.owner === "COUNT" ? holdActionService.updateCountTexts : holdActionService.updateDecisionTexts)(target, hold.slug, { idempotency_key, ...body }, isCurrent),
    postReplayCodes: HOLD_ACTION_POST_REPLAY_CODES,
    savedTitle: ({ hold }) => `Isi BA ${hold.ba_number} tersimpan`,
    draftOf: () => null,
  });
  const { command } = recovery;

  // A late read changes only the opening that started it.
  const change = (opened: ResponseQCHoldActionDTO, next: Partial<HoldActionSession>) =>
    setSession((now) => (now?.opened === opened ? { ...now, ...next } : now));

  async function readAgain() {
    if (!session) return;
    const { opened, hold } = session;
    change(opened, { reading: true, readFailed: false });
    const fresh = await command.checkData();
    if (fresh) recovery.clearSaved();
    const present = fresh ? presentHold(client.getQueryData<ResponseQCIncomingDTO>(qcIncomingKeys.scopedDetail(slug, scope)), hold.slug) : undefined;
    setSession((now) => {
      if (now?.opened !== opened) return now;
      if (!present) return { ...now, reading: false, readFailed: true };
      // The HOLD can end between the refusal and this read. A refusal that already ended the opening keeps the message of the server.
      const problem = present.ended !== null && now.problem?.kind !== "ended" ? { kind: "ended" as const, message: present.ended } : now.problem;
      return { ...now, reading: false, readFailed: false, stored: present.stored, problem };
    });
  }

  // The command holds a refusal or an unknown result, and the dialog shows it.
  async function finish(sending: Promise<CommandOutcomeResult<ResponseQCIncomingDTO>>) {
    const result = await sending.catch(() => null);
    if (!result?.sent) return;
    if (session) {
      const { hold, stored } = session;
      const version = presentHold(result.response, hold.slug)?.stored.version ?? stored.version + 1;
      setSavedVersions((now) => ({ ...now, [hold.slug]: version }));
    }
    setShown(false);
    setSession(null);
  }

  return {
    command,
    uncertain: recovery.uncertain,
    saved: recovery.saved,
    clearSaved: recovery.clearSaved,
    check: recovery.check,
    /** The page keeps its data through a failed read while this is true, also while the dialog holds typed texts. */
    pending: recovery.pending || shown,
    shown,
    session,
    /** The page shows this HOLD from before its saved texts, so its BA waits for a fresh read: the old texts must not be signed (BR5). */
    awaitsRead: (holdSlug: string, lotVersion: number): boolean => lotVersion < (savedVersions[holdSlug] ?? 0),
    /** Opens the texts of a HOLD. A save with an unknown result opens instead, whatever HOLD the user chose (DS-M07). */
    open: (hold: BaHold, texts: ResponseQCHoldActionDTO | null | undefined) => {
      if (!command.attempt) {
        // FS10: a new opening has a new key, also for the texts of a refused save.
        command.discard();
        const opened = { ...NO_HOLD_ACTION, ...texts };
        setSession({ hold, opened, stored: { version: hold.lot_version, texts: opened }, problem: null, reading: false, readFailed: false });
      }
      setShown(true);
    },
    reopen: () => setShown(true),
    close: () => {
      if (command.isSaving) return;
      setShown(false);
      if (!command.attempt) setSession(null);
    },
    /** Ends the opening with its typed texts. */
    drop: () => {
      setShown(false);
      setSession(null);
    },
    save: async (texts: HoldActionTexts): Promise<void> => {
      if (!session || session.reading || session.readFailed || session.problem?.kind === "ended") return;
      const { hold: { owner, slug: holdSlug, ba_number }, opened, stored } = session;
      change(opened, { problem: null });
      await finish(command.submit({ hold: { owner, slug: holdSlug, ba_number }, expected_lot_version: stored.version, ...texts }));
    },
    resend: (): Promise<void> => finish(command.resend()),
    /** Takes a refusal that is about the HOLD and reads the page again. False: the refusal is about the form. */
    refused: (error: ApiClientError): boolean => {
      const code = apiErrorCode(error) ?? "";
      const stale = code === "STALE_VERSION";
      if (!session || !(stale || ENDED_CODES.includes(code))) return false;
      change(session.opened, { problem: stale ? { kind: "stale", message: STALE_MESSAGE } : { kind: "ended", message: error.message } });
      void readAgain();
      return true;
    },
    readAgain,
  };
}
export type IncomingHoldAction = ReturnType<typeof useIncomingHoldAction>;

/** Whether the user holds the keys of "Simpan" for a HOLD of the given check (form-templates ui.md → Permission matrix). */
export function useCanChangeHoldAction(category: ResponseQCIncomingDTO["po"]["category"]): (owner: BaHold["owner"]) => boolean {
  const { has } = usePermissions();
  return (owner) => has(poPermission(category, "read")) && (owner === "COUNT"
    ? has(PERMISSIONS.qc.incomingCount) && has(poPermission(category, "receive"))
    : has(PERMISSIONS.qc.incomingDecide));
}
