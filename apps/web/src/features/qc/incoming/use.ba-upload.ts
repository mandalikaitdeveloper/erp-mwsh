import { useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { notifyManager, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { apiErrorCode } from "@/lib/api";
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

/**
 * The files of one open "Unggah BA". `choice` names this opening. `sent` counts the ones that are stored. `version` is the lot version
 * of the opening, and only the own stored files raise it: a refresh behind the dialog must not hide a change of the BA (form-templates
 * BR6, AB7).
 */
export type BaUploadSession = { choice: string; hold: BaHold; files: QCFileSelection[]; sent: number; version: number };
export type BaUploadProblem = { file?: string; message: string };
/**
 * A choice of files that ended because the lot changed. It counts only this choice: another account can store files too. `read` is the
 * read of the page after the refusal.
 */
export type BaUploadRefused = { choice: string; ba_number: string; lot_code: string; stored: number; total: number; read: "running" | "failed" | "done" };

type BaUploadOptions = {
  /** The exact reads of the page that show the files of a HOLD. */
  refreshQueryKeys: readonly QueryKey[];
  /** The version of a lot in the loaded data of the page. Undefined: the page does not show the lot. */
  shownVersion: (lotCode: string) => number | undefined;
  /** False while the page hides its detail: the toast of a stored BA then names no HOLD. */
  detailShown?: RefObject<boolean> | undefined;
};

/**
 * "Unggah BA" (BR52), one request per file. The page owns the files and the attempt, so a lost answer outlives the dialog
 * and every opener (FS10, FS12, L472).
 */
export function useBaUploadPart({ refreshQueryKeys, shownVersion, detailShown }: BaUploadOptions) {
  const client = useQueryClient();
  const notify = useSetAtom(notificationAtom);
  const startRequest = useQCDialogSession(true);
  const [shown, setShown] = useState(false);
  const [session, setSession] = useState<BaUploadSession | null>(null);
  const [problem, setProblem] = useState<BaUploadProblem | null>(null);
  // The notice of the newest refusal of each lot.
  const [refused, setRefused] = useState<readonly BaUploadRefused[]>([]);
  // The highest refused version of each lot code. A version never goes back, so an opening on it can only be refused again. It outlives
  // the notice, because another list of the page can still hold the refused version.
  const [refusedVersions, setRefusedVersions] = useState<ReadonlyMap<string, number>>(new Map());
  // The choice of the last stored file: `saved` of the command tells about its refresh.
  const [stored, setStored] = useState<{ choice: string; ba_number: string } | null>(null);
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
      attachmentService.upload(owner, hold, { file, title, document_type: "BERITA_ACARA", expected_version, idempotency_key, keeps_opening_version: true }, isCurrent),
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

  const awaitsRead = ({ lot_code, lot_version }: Pick<BaHold, "lot_code" | "lot_version">): boolean =>
    lot_version <= (refusedVersions.get(lot_code) ?? -Infinity);

  // A successful read can still answer the refused version, for example from a replica. A lot that left the page needs no other read.
  const showsRefused = (lot_code: string): boolean => awaitsRead({ lot_code, lot_version: shownVersion(lot_code) ?? Infinity });
  const stillRefused = useSyncExternalStore(
    (onChange) => client.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    () => [...refusedVersions.keys()].some(showsRefused),
    () => false,
  );

  /** "Periksa Data" and "Muat Ulang" of each notice: one read of the page answers all of them. The notices of the refused choices stay. */
  async function check() {
    const mark = (read: BaUploadRefused["read"]) => setRefused((all) => all.map((entry) => ({ ...entry, read })));
    mark("running");
    const fresh = await command.checkData();
    if (fresh) upload.clearSaved();
    mark(fresh ? "done" : "failed");
  }

  useQCRefusal(upload, (error, { selection_id, expected_version }) => {
    const now = current.current;
    if (now && apiErrorCode(error) === "STALE_VERSION") {
      const { choice, hold: { ba_number, lot_code } } = now;
      // The signed paper can differ from the changed texts, so QC checks it and chooses the files again in a new opening (AB7).
      setRefused((all) => [...all.filter((entry) => entry.lot_code !== lot_code),
        { choice, ba_number, lot_code, stored: now.sent, total: now.sent + now.files.length, read: "running" }]);
      setRefusedVersions((all) => new Map(all).set(lot_code, Math.max(expected_version, all.get(lot_code) ?? expected_version)));
      setProblem(null);
      setShown(false);
      update(null);
      for (const queryKey of [qcIncomingKeys.details(), qcPenyerahanKeys.lots()]) void client.invalidateQueries({ queryKey, refetchType: "none" });
      void check();
      return;
    }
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
        const result = again ? await command.resend()
          : await command.submit({ owner: now.hold.owner, hold: now.hold.slug, selection_id: id, file, title: defaultQCAttachmentTitle(file.name) || "Berita Acara", expected_version: now.version });
        if (!result.sent || !isCurrent()) return;
        setStored({ choice: now.choice, ba_number: now.hold.ba_number });
        update({ ...now, files: now.files.slice(1), sent: now.sent + 1, version: result.response.owner_version ?? now.version + 1 });
      }
      if (current.current) notify({ title: detailShown?.current === false ? "BA terunggah" : `BA ${current.current.hold.ba_number} terunggah`, message: "" });
      setShown(false);
      update(null);
    } catch {
      // The command holds a refusal or an unknown result, and the dialog shows it.
    } finally {
      running.current = false;
      if (isCurrent()) setBusy(false);
    }
  }

  // The notice of a refused or unknown choice already tells about its own stored files.
  const told = stored !== null && (refused.some(({ choice }) => choice === stored.choice) || (uncertain && stored.choice === session?.choice));

  return {
    command,
    uncertain,
    /** The page keeps its data through a failed read while this is true, also while the dialog holds chosen files and after a refused version. */
    pending: upload.pending || shown || refused.some(({ read }) => read !== "done"),
    saved: upload.saved,
    /** The BA whose stored files the page does not show, because its refresh failed. */
    unreadBa: upload.saved === "failed" && stored && !told ? stored.ba_number : null,
    clearSaved: () => {
      upload.clearSaved();
      setRefused((all) => all.map((entry) => (entry.read === "failed" ? { ...entry, read: "done" } : entry)));
    },
    check,
    shown,
    session,
    problem,
    /** The lots that changed after an opening. Each notice stays until the next opening of its lot. */
    refused,
    /** The page does not show each refused lot in a newer version yet, also when its notice ended. */
    needsRead: refused.every(({ read }) => read !== "running") && (refused.some(({ read }) => read === "failed") || stillRefused),
    /** The page shows the lot in a version that the server refused, so an opening waits for a fresh read (AB7). */
    awaitsRead,
    busy,
    setProblem,
    /** Opens the files of a HOLD. An upload with an unknown result opens instead, whatever HOLD the user chose (DS-M07). */
    open: (hold: BaHold) => {
      if (!command.attempt) {
        if (awaitsRead(hold)) return;
        update({ choice: crypto.randomUUID(), hold, files: [], sent: 0, version: hold.lot_version });
        setProblem(null);
        // A newer version of the same lot answers its notice. An opening of another lot does not, while the page is not read again.
        setRefused(refused.filter((entry) => entry.lot_code !== hold.lot_code && (entry.read !== "done" || showsRefused(entry.lot_code))));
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

/** "Unggah BA" of the Incoming page: from "Dokumen" of a lot, and from its check dialogs. */
export function useIncomingBaUpload(slug: string, detailShown?: RefObject<boolean>): BaUpload {
  const client = useQueryClient();
  const { scope } = useQCSession();
  const key = qcIncomingKeys.scopedDetail(slug, scope);
  return useBaUploadPart({
    refreshQueryKeys: [key],
    shownVersion: (lotCode) => client.getQueryData<ResponseQCIncomingDTO>(key)?.items?.flatMap(({ lots }) => lots).find(({ lot_code }) => lot_code === lotCode)?.version,
    detailShown,
  });
}
