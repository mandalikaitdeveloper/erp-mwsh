import { useRef, useState } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { notificationAtom } from "@/shared/store";
import * as attachmentService from "../attachment/attachment.service";
import { defaultQCAttachmentTitle } from "../attachment/qc-attachment-files";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import type { QCFileSelection } from "../qc-file-selection";
import { useQCCommand, useQCRefusal } from "../use.qc-command";
import { useQCDialogSession } from "../use.qc-dialog-session";
import { useQCSession } from "../use.qc-session";
import type { BaHold } from "./incoming-decision-forms";
import { qcIncomingKeys } from "./incoming.queries";

/** One file of one HOLD. `selection_id` names the file choice, because the key layer cannot read a File (FS10). */
type BaUploadPayload = { owner: BaHold["owner"]; hold: string; selection_id: string; file: File; title: string; expected_version: number };

/** The files of one open "Unggah BA". `sent` counts the ones that are stored; `version` follows them. */
export type BaUploadSession = { hold: BaHold; files: QCFileSelection[]; sent: number; version: number };
export type BaUploadProblem = { file?: string; message: string };

type BaUploadOptions = {
  /** The exact reads of the page that show the files of a HOLD. */
  refreshQueryKeys: readonly QueryKey[];
  /** The lot version of the HOLD in the fresh data of the page, if the page still has it. */
  readVersion: (client: QueryClient, holdSlug: string) => number | undefined;
};

/**
 * "Unggah BA" (BR52), one request per file. The page owns the files and the attempt, so a lost answer outlives the dialog
 * and every opener (FS10, FS12, L472).
 */
export function useBaUploadPart({ refreshQueryKeys, readVersion }: BaUploadOptions) {
  const client = useQueryClient();
  const notify = useSetAtom(notificationAtom);
  const startRequest = useQCDialogSession(true);
  const [shown, setShown] = useState(false);
  const [session, setSession] = useState<BaUploadSession | null>(null);
  const [problem, setProblem] = useState<BaUploadProblem | null>(null);
  const [busy, setBusy] = useState(false);
  // The loop over the files reads the session between two requests, before the next render.
  const current = useRef<BaUploadSession | null>(null);
  const running = useRef(false);
  const update = (next: BaUploadSession | null) => {
    current.current = next;
    setSession(next);
  };

  const upload = useQCCommand<BaUploadPayload, ResponseQCAttachmentDTO>({
    target: "ba",
    send: ({ owner, hold, file, title, expected_version }, idempotency_key, isCurrent) =>
      attachmentService.upload(owner, hold, { file, title, document_type: "BERITA_ACARA", expected_version, idempotency_key }, isCurrent),
    // Each one follows from the version of the lot, and the version never goes back.
    postReplayCodes: ["STALE_VERSION", "QC_ATTACHMENT_LOCKED", "DOCUMENT_LIMIT_REACHED"],
    refreshQueryKeys,
    // One toast after the last file.
    savedTitle: () => null,
    onCommit: () => {
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      for (const queryKey of [qcIncomingKeys.details(), qcPenyerahanKeys.lots()]) void client.invalidateQueries({ queryKey, refetchType: "none" });
    },
  });
  const { command, uncertain } = upload;

  useQCRefusal(upload, (error, { selection_id }) => {
    // Only a refusal of the file itself belongs to its row; the rest is about the HOLD (ui.md → Forms).
    setProblem({ file: [400, 413, 422].includes(error.status) ? selection_id : undefined, message: error.message });
    if (error.status === 409) for (const queryKey of [qcIncomingKeys.details(), qcPenyerahanKeys.lots()]) void client.invalidateQueries({ queryKey });
  });

  async function run(first: "submit" | "resend") {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    const isCurrent = startRequest();
    try {
      for (let now = current.current, again = first === "resend"; now && now.files.length > 0; now = current.current, again = false) {
        const { id, file } = now.files[0]!;
        const expected_version = Math.max(now.version, readVersion(client, now.hold.slug) ?? 0);
        const result = again ? await command.resend()
          : await command.submit({ owner: now.hold.owner, hold: now.hold.slug, selection_id: id, file, title: defaultQCAttachmentTitle(file.name) || "Berita Acara", expected_version });
        if (!result.sent || !isCurrent()) return;
        update({ ...now, files: now.files.slice(1), sent: now.sent + 1, version: result.response.owner_version ?? expected_version + 1 });
      }
      if (current.current) notify({ title: `BA ${current.current.hold.ba_number} terunggah`, message: "" });
      setShown(false);
      update(null);
    } catch {
      // The command holds a refusal or an unknown result, and the dialog shows it.
    } finally {
      running.current = false;
      if (isCurrent()) setBusy(false);
    }
  }

  return {
    command,
    uncertain,
    pending: upload.pending,
    saved: upload.saved,
    clearSaved: upload.clearSaved,
    check: upload.check,
    shown,
    session,
    problem,
    busy,
    setProblem,
    /** Opens the files of a HOLD. An upload with an unknown result opens instead, whatever HOLD the user chose (DS-M07). */
    open: (hold: BaHold) => {
      if (!command.attempt) {
        update({ hold, files: [], sent: 0, version: hold.lot_version });
        setProblem(null);
      }
      setShown(true);
    },
    reopen: () => setShown(true),
    close: () => {
      if (running.current) return;
      setShown(false);
      if (!command.attempt) update(null);
    },
    setFiles: (files: QCFileSelection[]) => {
      if (current.current) update({ ...current.current, files });
    },
    send: () => void run("submit"),
    resend: () => void run("resend"),
  };
}
export type BaUpload = ReturnType<typeof useBaUploadPart>;

const versionOfHold = (incoming: ResponseQCIncomingDTO | undefined, holdSlug: string): number | undefined =>
  incoming?.items?.flatMap((item) => item.lots).find((lot) => [...lot.decisions, ...lot.counts].some(({ slug }) => slug === holdSlug))?.version;

/** "Unggah BA" of the Incoming page: from "Dokumen" of a lot, and from its check dialogs. */
export function useIncomingBaUpload(slug: string): BaUpload {
  const { scope } = useQCSession();
  const queryKey = qcIncomingKeys.scopedDetail(slug, scope);
  return useBaUploadPart({
    refreshQueryKeys: [queryKey],
    readVersion: (client, holdSlug) => versionOfHold(client.getQueryData<ResponseQCIncomingDTO>(queryKey), holdSlug),
  });
}
