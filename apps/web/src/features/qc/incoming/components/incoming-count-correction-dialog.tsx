import { useEffect, useState } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { countStartValues } from "../incoming-count-form.schema";
import { correctionNeedsRelease, countLots } from "../incoming-count-forms";
import { countRefusalMessage } from "../incoming-errors";
import type { CountRecovery } from "../use.incoming-count";
import { useReturnFocusToPage } from "../use.return-focus";
import { CountDoneDialog } from "./count-done-dialog";
import { CountLotDialog } from "./count-lot-dialog";
import type { IncomingCountCorrectionTarget } from "./incoming-history-row";

const DESCRIPTION = "Membatalkan hitung terakhir lot ini dan mencatat hasil hitung baru.";

/** "Koreksi Hitung": the last count of one lot, entered again from its own lines (D4, BR14). Mount it while it is open. */
export function IncomingCountCorrectionDialog({ incoming, target, recovery, reload, onClose }: {
  incoming: ResponseQCIncomingDTO;
  target: Pick<IncomingCountCorrectionTarget, "sourceSlug" | "lotSlug">;
  recovery: CountRecovery;
  reload: () => Promise<boolean>;
  onClose: () => void;
}) {
  const returnFocus = useReturnFocusToPage(true);
  const lot = countLots(incoming, target.sourceSlug).find((entry) => entry.slug === target.lotSlug);
  const { has } = usePermissions();
  const sourceLot = (incoming.items ?? []).flatMap((item) => item.lots).find((entry) => entry.slug === target.lotSlug);
  const count = sourceLot?.counts.find((entry) => entry.slug === target.sourceSlug);
  // The form shows a refusal and lets its attempt go. A text that replaces the form keeps the message (FS12).
  const { firstSendFailure, postReplayRejection } = recovery.command;
  const refused = firstSendFailure ?? postReplayRejection;
  const [refusal, setRefusal] = useState<string | null>(null);
  useEffect(() => {
    if (refused) setRefusal(countRefusalMessage(refused.error));
  }, [refused?.key]);
  // A kept attempt already reversed its own source when its first request landed.
  if (!lot || !count || (count.reversed && !recovery.command.attempt)) {
    return (
      <CountDoneDialog title="Koreksi Hitung" message="Hitung ini tidak tersedia atau sudah dikoreksi." refusal={refusal} onClose={onClose}
        onCloseAutoFocus={returnFocus} />
    );
  }
  // full-inspection BR18: the HOLD can get its order while the dialog is open. A sent correction waits for its sure answer (FS12).
  if (!recovery.command.attempt && !has(PERMISSIONS.qc.incomingRelease) && sourceLot && correctionNeedsRelease(sourceLot, count)) {
    return (
      <CountDoneDialog title="Koreksi Hitung" message="Lot ini menunggu hasil Hitung 100%. Hanya Kepala QC yang bisa mengoreksi hitungannya."
        refusal={refusal} onClose={onClose} onCloseAutoFocus={returnFocus} />
    );
  }
  const start = countStartValues(count, lot.unit);
  const boxes = count.box_lines.reduce((sum, line) => sum + line.box_count, 0);
  // A full count weighs every box, so the weights of a source that left boxes closed are no start (full-inspection BR8).
  const weighsAgain = lot.full_count === true && (count.opened_box_count ?? 0) < boxes;
  return (
    <CountLotDialog incoming={incoming}
      title="Koreksi Hitung" description={DESCRIPTION} saveLabel="Simpan Koreksi"
      lots={[lot]} lot={{ ...lot, is_correction: true }} onLotChange={() => undefined}
      startOf={() => (weighsAgain ? { ...start, weights: [] } : start)} recovery={recovery} reload={reload} onClose={onClose} onSaved={onClose}
      bodyOf={(item, values) => ({
        expected_version: incoming.version, expected_po_version: incoming.po.version, correction_kind: "COUNT",
        source_event_slug: target.sourceSlug, reason: values.reason.trim(), count_items: [item],
      })}
    >
      {(form) => (
        <TextareaForm name="reason" control={form.control} label="Alasan Koreksi" required maxLength={500}
          className="min-h-16 max-sm:text-base" error={form.formState.errors.reason} />
      )}
    </CountLotDialog>
  );
}
