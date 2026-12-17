import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { TextareaForm } from "@/components/ui/form/text.area";
import { countStartValues } from "../incoming-count-form.schema";
import { countLots } from "../incoming-count-forms";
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
  const count = (incoming.items ?? []).flatMap((item) => item.lots).find((entry) => entry.slug === target.lotSlug)?.counts
    .find((entry) => entry.slug === target.sourceSlug);
  // A kept attempt already reversed its own source when its first request landed.
  if (!lot || !count || (count.reversed && !recovery.command.attempt)) {
    return (
      <CountDoneDialog title="Koreksi Hitung" message="Hitung ini tidak tersedia atau sudah dikoreksi." onClose={onClose}
        onCloseAutoFocus={returnFocus} />
    );
  }
  return (
    <CountLotDialog incoming={incoming}
      title="Koreksi Hitung" description={DESCRIPTION} saveLabel="Simpan Koreksi"
      lots={[lot]} lot={{ ...lot, is_correction: true }} onLotChange={() => undefined} hasNext={false}
      start={countStartValues(count, lot.unit)} recovery={recovery} reload={reload} onClose={onClose} onSaved={onClose}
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
