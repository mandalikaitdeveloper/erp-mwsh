import { useEffect, useState } from "react";
import { useSetAtom } from "jotai";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { useIncomingSupplierBatch, type SupplierBatchRecovery } from "../use.incoming-supplier-batch";
import { IncomingBatchDialog } from "./incoming-batch-dialog";

/** The "Ubah Terima Fisik" part of the Incoming page (N12): the attempt, and whether its dialog is open. */
export type IncomingBatchPartState = SupplierBatchRecovery & {
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
};

/**
 * Call it in the page that stays mounted while the detail hides, so the attempt outlives the dialog (FS12, L472). The page
 * keeps its data through a temporary read failure while the dialog is open, so the entries and their messages stay.
 */
export function useIncomingBatchPart(slug: string): IncomingBatchPartState {
  const batch = useIncomingSupplierBatch(slug);
  const [dialogOpen, setDialogOpen] = useState(false);
  return { ...batch, pending: batch.pending || dialogOpen, dialogOpen, setDialogOpen };
}

/** BR46: the keys of Terima Fisik, with the PO category keys (contract §5). */
function useReceiveAllowed(incoming: ResponseQCIncomingDTO | undefined): boolean {
  const { has } = usePermissions();
  if (!incoming) return false;
  const { category } = incoming.po;
  return has(PERMISSIONS.qc.incomingReceive) && has(qcCategoryRead(category)) && has(poPermission(category, "receive"));
}

type IncomingBatchNoticeProps = {
  batch: SupplierBatchRecovery;
  /** The receive keys (BR46): without them the notice offers no resend. */
  allowed: boolean;
  onReload: () => Promise<boolean>;
  /** The dialog is open and shows the attempt itself. */
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
};

/**
 * The save of "Ubah Terima Fisik" while its dialog is closed: a refresh that failed, or an unknown result (DS-M07). "Kirim
 * Ulang" carries the attempt also when no lot is open and the button of the page is gone (N12).
 */
export function IncomingBatchNotice({ batch, allowed, onReload, open = false, onOpen, onClose }: IncomingBatchNoticeProps) {
  const { command, saved } = batch;
  if (open) return null;
  if (saved === "failed") {
    // One text for every save of the dialog: the SJ number, the batches, or both (BR68).
    return <MutationOutcomeNotice title="Perubahan Terima Fisik tersimpan. Data terbaru gagal dimuat." actionLabel="Muat Ulang" onAction={() => void onReload()} />;
  }
  if (!batch.uncertain) return null;
  const canResend = command.canResend && allowed && onOpen !== undefined;
  const resend = () => {
    // The dialog shows the batches of the attempt while the answer is awaited, and the errors of a refusal.
    onOpen?.();
    command.resend().then((result) => { if (result.sent) onClose?.(); }).catch(() => undefined);
  };
  return (
    <div className="flex flex-col gap-2">
      <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={canResend ? "Kirim ulang data yang sama untuk memastikan statusnya." : undefined}
        actionLabel={canResend ? "Periksa Data" : "Periksa Akses"} onAction={() => void onReload()} disabled={command.isSaving} />
      {canResend && <Button type="button" size="sm" variant="outline" className="w-fit max-sm:h-11" disabled={command.isSaving} onClick={resend}>Kirim Ulang</Button>}
    </div>
  );
}

/**
 * The page shows a sure refusal that arrives while the dialog is closed, for example the answer of "Kirim Ulang" after a
 * cancelled Incoming closed the dialog (AC99). Showing it ends the attempt, so the notice of an unknown result goes (FS12). Any
 * other rejection, also a generic 422, keeps the attempt for a resend.
 */
function IncomingBatchRefusal({ batch }: { batch: SupplierBatchRecovery }) {
  const setError = useSetAtom(errorAtom);
  useQCRefusal(batch, (error) => setError({ message: error.message }));
  return null;
}

type IncomingBatchPartProps = {
  batch: IncomingBatchPartState;
  /** The Incoming of the page, or undefined while the page hides it (403, 404). */
  incoming: ResponseQCIncomingDTO | undefined;
  /** The time of the last successful detail read. */
  readAt: number;
  onReload: () => Promise<boolean>;
};

/**
 * The page notice and the dialog of "Ubah Terima Fisik". The page renders it above its content, also while the detail hides:
 * the notice then offers no resend (DS-M07).
 */
export function IncomingBatchPart({ batch, incoming, readAt, onReload }: IncomingBatchPartProps) {
  const { has } = usePermissions();
  const allowed = useReceiveAllowed(incoming);
  const { clearSaved, setDialogOpen, setStale } = batch;
  const hidden = incoming === undefined;
  // A successful read shows the saved batch, so its "Muat Ulang" notice ends.
  useEffect(() => { clearSaved(); }, [readAt]);
  // A hidden detail ends the notice of a saved batch, the 409 warning, and the dialog. An attempt with an unknown result stays.
  useEffect(() => {
    if (!hidden) return;
    clearSaved();
    setStale(false);
    setDialogOpen(false);
  }, [hidden]);
  const open = batch.dialogOpen && incoming !== undefined && allowed;
  return (
    <>
      <IncomingBatchNotice batch={batch} allowed={allowed} onReload={onReload} open={open} onOpen={() => setDialogOpen(true)} onClose={() => setDialogOpen(false)} />
      {/* The dialog shows the refusals of its own saves at their fields; the page owner takes them only while it is closed. */}
      {!open && <IncomingBatchRefusal batch={batch} />}
      {open && (
        <IncomingBatchDialog incoming={incoming} recovery={batch} onReload={onReload} canPreview={has(qcCategoryRead(incoming.po.category))}
          onClose={() => setDialogOpen(false)} />
      )}
    </>
  );
}

// The statuses after the receipt that the API accepts for a change (BR68): `AWAITING_RECEIPT` and `CANCELLED` refuse it.
const EDITABLE_STATUSES: ReadonlySet<ResponseQCIncomingDTO["status"]> = new Set(["QUANTITY_CHECK", "QUALITY_CHECK", "INSPECTION_COMPLETED"]);

/** "Ubah Terima Fisik" is there after the receipt, while a lot is open (BR41, BR44) or the SJ number is internal (BR68), with its keys (BR46). */
export function useBatchEditable(incoming: ResponseQCIncomingDTO | undefined): boolean {
  const allowed = useReceiveAllowed(incoming);
  if (!incoming || !allowed || !EDITABLE_STATUSES.has(incoming.status)) return false;
  return (incoming.items ?? []).some((item) => item.lots.some(isLotBatchOpen)) || incoming.delivery_note_number_internal === true;
}

type IncomingBatchOpenerProps = {
  batch: IncomingBatchPartState;
  incoming: ResponseQCIncomingDTO;
  /** Another write of the page has an unknown result (ui.md → Uncertain save). */
  locked: boolean;
};

/** "Ubah Terima Fisik" beside "Terima Fisik". */
export function IncomingBatchOpener({ batch, incoming, locked }: IncomingBatchOpenerProps) {
  if (!useBatchEditable(incoming)) return null;
  // An open command keeps its own button, because that button opens its attempt again.
  return (
    <Button type="button" size="sm" variant="outline" className="max-sm:h-11" disabled={locked && !batch.uncertain} onClick={() => batch.setDialogOpen(true)}>
      <PencilLine className="mr-1.5 size-3.5" aria-hidden /> Ubah Terima Fisik
    </Button>
  );
}
