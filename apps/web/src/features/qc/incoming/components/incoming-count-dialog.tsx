import { useEffect, useState } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCFormError } from "../../components/qc-ui";
import { blankCountValues } from "../incoming-count-form.schema";
import { countLots } from "../incoming-count-forms";
import type { CountRecovery } from "../use.incoming-count";
import { useReturnFocusToPage } from "../use.return-focus";
import { CountDoneDialog } from "./count-done-dialog";
import { CountLotDialog } from "./count-lot-dialog";

/** "Hitung Kuantitas": the uncounted lots, one per view, each with its own save (D2, BR15). Mount it while it is open. */
export function IncomingCountDialog({ incoming, recovery, reload, onClose, onFinish }: {
  incoming: ResponseQCIncomingDTO;
  recovery: CountRecovery;
  reload: () => Promise<boolean>;
  onClose: () => void;
  /** A saved count closes the dialog. */
  onFinish: (lotSlug: string) => void;
}) {
  const returnFocus = useReturnFocusToPage(true);
  const all = countLots(incoming);
  const attempt = recovery.command.attempt;
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [slug, setSlug] = useState(() => attempt?.payload.lot.slug ?? all.find((lot) => lot.countable)?.slug);
  const [takenLot, setTakenLot] = useState<string | null>(null);
  // An unknown save keeps its lot, also when the Incoming already shows it as counted.
  const uncertainLot = attempt?.replay ? all.find((lot) => lot.slug === attempt.payload.lot.slug) : undefined;
  const open = uncertainLot ? [uncertainLot] : all.filter((lot) => lot.countable && lot.slug !== savedSlug);
  const shown = uncertainLot ?? open.find((lot) => lot.slug === slug);
  // The lot after the shown one, and the first one after the last. An unknown save hides the other lots, but goes on to them.
  const place = all.findIndex((lot) => lot.slug === shown?.slug);
  const next = [...all.slice(place + 1), ...all.slice(0, Math.max(place, 0))].find((lot) => lot.countable && lot.slug !== savedSlug);
  // "Simpan & Lanjut" waits for the fresh Incoming, because each save changes its version.
  const waiting = savedSlug !== null && (recovery.saved !== null || all.some((lot) => lot.slug === savedSlug && lot.countable));

  // Another user counted the shown lot: its entries have no use, so the dialog starts again on the next lot.
  const firstOpen = open[0]?.slug;
  const taken = shown ? undefined : all.find((lot) => lot.slug === slug)?.lot_code;
  useEffect(() => {
    if (shown || firstOpen === undefined) return;
    setTakenLot(taken ?? null);
    setSlug(firstOpen);
  }, [shown, firstOpen, taken]);

  if (open.length === 0) {
    return <CountDoneDialog title="Hitung Kuantitas" message="Semua lot sudah dihitung." onClose={onClose} onCloseAutoFocus={returnFocus} />;
  }
  if (!shown) return null;
  return (
    <CountLotDialog incoming={incoming}
      title="Hitung Kuantitas" description="Hitung lot dari isi per box dan jumlah box. Setiap simpan mencatat satu lot." saveLabel="Simpan Hitung"
      lots={open} lot={shown} onLotChange={(changed) => { setTakenLot(null); setSlug(changed); }} hasNext={next !== undefined}
      start={blankCountValues()} recovery={recovery} reload={reload} onClose={onClose} waiting={waiting}
      notice={<QCFormError message={takenLot ? `Lot ${takenLot} sudah dihitung oleh pengguna lain. Isian lot itu tidak disimpan.` : undefined} />}
      bodyOf={(item) => ({ expected_version: incoming.version, expected_po_version: incoming.po.version, count_items: [item] })}
      onSaved={(after) => {
        if (after === "close" || !next) return onFinish(shown.slug);
        setTakenLot(null);
        setSavedSlug(shown.slug);
        setSlug(next.slug);
      }}
    />
  );
}
