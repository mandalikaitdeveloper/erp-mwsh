import { useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ListChecks } from "lucide-react";
import { useForm } from "react-hook-form";
import type { QCFullInspectionCheckDTO } from "@erp/shared/enums";
import { RequestQCIncomingFullInspectionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import { QCDialogHeader, QCFormError } from "@/features/qc/components/qc-ui";
import { showQCApiError } from "@/features/qc/qc-form";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { countLots, openCountHold } from "../incoming-count-forms";
import { decisionContext, openDecisionHold, sortMoveNeedsReason, type DecisionLotRow } from "../incoming-decision-forms";
import { fullInspectionErrorPath } from "../incoming-errors";
import { useIncomingFullInspection, type FullInspectionCommand } from "../use.incoming";
import type { LotCommandRecovery } from "../use.lot-command-recovery";
import { useReturnFocusToPage } from "../use.return-focus";
import { touchField } from "./lot-fields";

const REASON_MAX = 500;
const MoveReasonSchema = RequestQCIncomingFullInspectionSchema.pick({ reason: true }).required();
const MOVE_LABEL: Record<QCFullInspectionCheckDTO, string> = { COUNT: "Pindahkan ke Hitung 100%", QUALITY: "Pindahkan ke Sortir 100%" };
const CHECK_NAME: Record<QCFullInspectionCheckDTO, string> = { COUNT: "Cek Kuantitas", QUALITY: "Cek Kualitas" };

/** special-test BR15, full-inspection BR14: a sort cannot check what a destructive test found. */
export function DestructiveSortWarning() {
  return <p role="note" className="rounded-md border border-warning/40 px-3 py-2.5 text-sm">Uji khusus merusak sampel: sortir tidak bisa memeriksa karakteristik ini.</p>;
}

type MoveCardProps = {
  incoming: ResponseQCIncomingDTO;
  row: DecisionLotRow;
  /** The attempt of the page (`useIncomingFullInspection`), so it outlives this card (FS12, L472). */
  move: LotCommandRecovery<FullInspectionCommand>;
  /** Another write of the Incoming runs or has an unknown result. */
  disabled: boolean;
  onMoved: () => void;
};

/**
 * Kepala QC moves an open HOLD to a full inspection (full-inspection BR13). The owner mounts it only while the lot offers the move (BR4).
 * It is no `<form>`, so it can sit inside the form of a lot dialog. `needsReason`: BR14.
 */
export function FullInspectionMoveCard({ incoming, row: { lot }, move, disabled, onMoved, check, needsReason = false }: MoveCardProps & { check: QCFullInspectionCheckDTO; needsReason?: boolean }) {
  const id = useId();
  const { command, uncertain } = move;
  const form = useForm({ resolver: zodResolver(MoveReasonSchema), defaultValues: { reason: command.attempt?.payload.body.reason ?? "" } });
  const busy = command.isSaving;
  const label = MOVE_LABEL[check];
  useQCRefusal(move, (error) => {
    // Without the field, a missing reason is a message of the card.
    showQCApiError(error, form.setError, (path) => (needsReason ? fullInspectionErrorPath(path) : null));
    // The entries stay, and the Incoming loads again (ui.md → States).
    if (error.status === 409) void move.check();
  });

  const finish = (sending: ReturnType<typeof command.resend>) => void sending.then(({ sent }) => { if (sent) onMoved(); }, () => undefined);
  const send = (reason?: string) => finish(command.submit({
    lot_code: lot.lot_code,
    body: { expected_version: incoming.version, lot_slug: lot.slug, expected_lot_version: lot.version, check, ...(reason !== undefined && { reason }) },
  }));
  const save = () => {
    if (needsReason) { void form.handleSubmit(({ reason }) => send(reason))(); return; }
    form.clearErrors();
    send();
  };
  return (
    <Can allOf={[PERMISSIONS.qc.incomingRelease, poPermission(incoming.po.category, "read")]}>
      <section aria-labelledby={id} className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5">
        <div>
          <h3 id={id} className="text-sm font-semibold text-foreground">{label}</h3>
          <p className="text-xs text-muted-foreground">Berita Acara lama tetap berlaku.</p>
        </div>
        {uncertain && <QCCommandNotice command={command} subject="pemindahan" onCheck={() => void move.check()} />}
        {needsReason && (
          <>
            <DestructiveSortWarning />
            <fieldset disabled={uncertain || busy} className="min-w-0">
              <InputForm name="reason" control={form.control} label="Alasan" required maxLength={REASON_MAX} autoComplete="off" className={touchField} />
            </fieldset>
          </>
        )}
        <QCFormError message={form.formState.errors.root?.message} />
        {uncertain
          ? command.canResend && <Button type="button" size="sm" className="w-fit max-sm:h-11" disabled={busy} onClick={() => finish(command.resend())}>Kirim Ulang</Button>
          : (
            <Button type="button" variant="outline" size="sm" className="w-fit max-sm:h-11" disabled={disabled || busy} onClick={save}>
              <ListChecks className="size-3.5" aria-hidden /> {busy ? "Memindahkan..." : label}
            </Button>
          )}
      </section>
    </Can>
  );
}

/** The attempt of the page for this check of this lot. Its card stays, also when the fresh Incoming already has the order (DS-M07). */
const sentMove = ({ command }: MoveCardProps["move"], lotSlug: string, check: QCFullInspectionCheckDTO) => {
  const body = command.attempt?.payload.body;
  return body?.lot_slug === lotSlug && body.check === check ? body : undefined;
};

/** The quality HOLD that can move to "Sortir 100%": not when the lot refuses it (full-inspection BR4) or waits for its result. */
function sortableHold({ item, lot }: DecisionLotRow) {
  const { hold, full_sort } = decisionContext(lot, item.unit.name, lot.sampling_plan);
  return full_sort.offered ? hold : undefined;
}

/** The move of a quality HOLD to "Sortir 100%". */
export function SortMoveCard(props: MoveCardProps) {
  const sent = sentMove(props.move, props.row.lot.slug, "QUALITY");
  const hold = sortableHold(props.row);
  if (!sent && !hold) return null;
  return <FullInspectionMoveCard {...props} check="QUALITY" needsReason={sent ? sent.reason !== undefined : hold !== undefined && sortMoveNeedsReason(hold)} />;
}

/** `holdSlug`: the HOLD that the user chose to move. Another HOLD of the same lot needs a new choice (full-inspection BR13). */
export type MoveTarget = { lotSlug: string; check: QCFullInspectionCheckDTO; holdSlug: string };

/** The move part of the Incoming page: the attempt, and the HOLD whose dialog is open. It outlives the dialog (FS12, L472). */
export function useFullInspectionMovePart(slug: string) {
  const move = useIncomingFullInspection(slug);
  // The last choice stays after a close, because a kept attempt belongs to it: only an open dialog sends a move.
  const [chosen, setChosen] = useState<MoveTarget | null>(null);
  const [open, setOpen] = useState(false);
  const target = open ? chosen : null;
  const kept = move.command.attempt ? chosen : null;
  return {
    move,
    target,
    /** A kept attempt opens its own lot, whatever the user chose (DS-M07). */
    open: (next?: MoveTarget) => {
      // FS10: a new open without a kept attempt starts with a new key, also after a sure refusal.
      if (!move.command.attempt) move.command.discard();
      if (!kept && next) setChosen(next);
      setOpen(true);
    },
    close: () => setOpen(false),
    kept,
    /** The page keeps its data through a failed read while this is true. */
    pending: move.pending || target !== null,
  };
}
export type FullInspectionMovePart = ReturnType<typeof useFullInspectionMovePart>;

/** What the steps of the lots need to open a move. */
export type MoveAction = {
  start: (target: MoveTarget) => void;
  /** The HOLD that each lot offers to move, by the slug of the lot (full-inspection BR4, BR13). */
  offers: Record<QCFullInspectionCheckDTO, ReadonlyMap<string, string>>;
  isDisabled: (target: Pick<MoveTarget, "lotSlug" | "check">) => boolean;
};

/** `locked`: a write of the Incoming has an unknown result. Then only the lot of an unknown move opens it again. */
export function moveActionOf({ move, open, kept }: FullInspectionMovePart, incoming: ResponseQCIncomingDTO, locked: boolean): MoveAction {
  const rows = (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ item, lot })));
  return {
    start: open,
    offers: {
      COUNT: new Map(countLots(incoming).flatMap(({ slug, hold, can_order_full_count }) => (hold && can_order_full_count ? [[slug, hold.slug] as const] : []))),
      QUALITY: new Map(rows.flatMap((row) => {
        const hold = sortableHold(row);
        return hold ? [[row.lot.slug, hold.slug] as const] : [];
      })),
    },
    // After a save the page still shows the old version until its refresh ends.
    isDisabled: ({ lotSlug, check }) => (move.uncertain ? kept?.lotSlug !== lotSlug || kept.check !== check : locked || move.pending),
  };
}

/** Opens the move of one HOLD from its step. It needs no key of the check (ui.md → Tindak Lanjut Hold). */
export function FullInspectionMoveButton({ action, lot, check }: { action: MoveAction; lot: { slug: string; lot_code: string }; check: QCFullInspectionCheckDTO }) {
  const holdSlug = action.offers[check].get(lot.slug);
  if (holdSlug === undefined) return null;
  const target = { lotSlug: lot.slug, check, holdSlug };
  return (
    <Button type="button" size="sm" variant="outline" className="max-sm:h-11" aria-description={lot.lot_code} disabled={action.isDisabled(target)} onClick={() => action.start(target)}>
      {MOVE_LABEL[check]}
    </Button>
  );
}

/** The unknown or unread result of a move while its dialog is closed (DS-M07). Without `onOpen` the page hides the lot, so nothing can be sent again. */
export function FullInspectionMoveNotice({ part: { move, target }, onOpen, onCheck }: { part: FullInspectionMovePart; onOpen?: () => void; onCheck: () => void }) {
  const { command, uncertain, saved } = move;
  if (target) return null;
  if (uncertain) {
    return <QCCommandNotice command={onOpen ? command : { ...command, canResend: false }} subject="pemindahan" onCheck={onCheck}
      {...(onOpen && { open: { label: "Lihat Pemindahan", onClick: onOpen } })} />;
  }
  return saved === "failed" ? <QCSavedNotice what="Pemindahan" onReload={onCheck} /> : null;
}

type MoveDialogProps = { incoming: ResponseQCIncomingDTO; part: FullInspectionMovePart; locked: boolean };

/** "Tindak Lanjut Hold" with the move of one check. */
export function FullInspectionMoveDialog({ incoming, part, locked }: MoveDialogProps) {
  const row = (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ item, lot }))).find(({ lot }) => lot.slug === part.target?.lotSlug);
  if (!part.target || !row) return null;
  return <OpenMoveDialog incoming={incoming} part={part} locked={locked} row={row} target={part.target} />;
}

const MOVE_ENDED = "Lot ini tidak bisa dipindahkan lagi. Periksa status terbarunya di halaman Incoming.";
const HOLD_REPLACED = "Hold lot ini sudah berganti. Periksa status terbarunya di halaman Incoming.";

function OpenMoveDialog({ incoming, part: { move, close }, locked, row, target: { check, holdSlug } }: MoveDialogProps & { row: DecisionLotRow; target: MoveTarget }) {
  const { item, lot } = row;
  const { uncertain, command: { isSaving } } = move;
  const returnFocus = useReturnFocusToPage(true);
  const leave = useLeaveUnknownSave(uncertain, close);
  const requestClose = () => { if (!isSaving) leave.requestClose(); };
  const activeHold = check === "QUALITY" ? openDecisionHold(lot) : openCountHold(lot);
  const replaced = activeHold !== undefined && activeHold.slug !== holdSlug;
  const offered = sentMove(move, lot.slug, check) !== undefined
    || (!replaced && (check === "QUALITY" ? sortableHold(row) !== undefined : countLots(incoming).some((entry) => entry.slug === lot.slug && entry.can_order_full_count)));
  const card = { incoming, row, move, disabled: locked && !uncertain, onMoved: close };
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader icon={ListChecks} title="Tindak Lanjut Hold" description={`${CHECK_NAME[check]} · ${lot.lot_code} · ${item.item.name}`} />
          {/* A refusal can end the offer, for example after a move of another user. */}
          {!offered && <p role="status" className="text-sm text-foreground">{replaced ? HOLD_REPLACED : MOVE_ENDED}</p>}
          {offered && (check === "QUALITY" ? <SortMoveCard {...card} /> : <FullInspectionMoveCard {...card} check="COUNT" />)}
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={isSaving} onClick={requestClose}>{uncertain || !offered ? "Tutup" : "Batal"}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
