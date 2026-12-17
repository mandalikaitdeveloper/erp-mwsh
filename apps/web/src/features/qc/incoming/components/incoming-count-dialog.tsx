import { useEffect, useState } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCFormError } from "../../components/qc-ui";
import { countStartOf } from "../incoming-count-form.schema";
import { countLots } from "../incoming-count-forms";
import type { CountRecovery } from "../use.incoming-count";
import { useReturnFocusToPage } from "../use.return-focus";
import { CountDoneDialog } from "./count-done-dialog";
import { CountLotDialog } from "./count-lot-dialog";

/** "Cek Kuantitas": the uncounted lots, one per view, each with its own save (D2, BR15). Mount it while it is open. */
export function IncomingCountDialog({ incoming, initialLot, recovery, reload, onClose, onFinish }: {
  incoming: ResponseQCIncomingDTO;
  /** The lot that the user chose on the page. */
  initialLot?: string | undefined;
  recovery: CountRecovery;
  reload: () => Promise<boolean>;
  onClose: () => void;
  /** A saved count closes the dialog. */
  onFinish: (lotSlug: string) => void;
}) {
  const returnFocus = useReturnFocusToPage(true);
  const all = countLots(incoming);
  const attempt = recovery.command.attempt;
  const [saved, setSaved] = useState<{ slug: string; version: number } | null>(null);
  const [slug, setSlug] = useState(() => attempt?.payload.lot.slug ?? (all.find((lot) => lot.countable && lot.slug === initialLot) ?? all.find((lot) => lot.countable && !lot.hold) ?? all.find((lot) => lot.countable))?.slug);
  const [takenLot, setTakenLot] = useState<string | null>(null);
  // An unknown save keeps its lot, also when the Incoming already shows it as counted.
  const uncertainLot = attempt?.replay ? all.find((lot) => lot.slug === attempt.payload.lot.slug) : undefined;
  // "Simpan & Lanjut" and the next check of the same lot wait for the fresh Incoming, because each save changes its version.
  const waiting = saved !== null && (recovery.saved !== null || incoming.version < saved.version);
  // A released lot leaves the list at once. A Cek ulang keeps its lot.
  const left = (lot: { slug: string }) => waiting && lot.slug === saved.slug && slug !== saved.slug;
  // BR34: a held lot waits for its own follow-up, so it never stands in the list of the lots to count.
  const followed = all.find((lot) => lot.slug === slug && lot.countable && lot.hold && !left(lot));
  const toCount = all.filter((lot) => lot.countable && !lot.hold && !left(lot));
  const open = uncertainLot ? [uncertainLot] : followed ? [followed] : toCount;
  const shown = uncertainLot ?? open.find((lot) => lot.slug === slug);
  // The lot after the shown one, and the first one after the last. An unknown save hides the other lots, but goes on to them.
  const place = all.findIndex((lot) => lot.slug === shown?.slug);
  const next = shown?.hold ? undefined
    : [...all.slice(place + 1), ...all.slice(0, Math.max(place, 0))].find((lot) => toCount.includes(lot) && lot.slug !== shown?.slug);

  // Another user counted the shown lot: its entries have no use, so the dialog starts again on the next lot.
  const firstOpen = open[0]?.slug;
  const taken = shown ? undefined : all.find((lot) => lot.slug === slug)?.lot_code;
  useEffect(() => {
    if (shown || firstOpen === undefined) return;
    setTakenLot(taken ?? null);
    setSlug(firstOpen);
  }, [shown, firstOpen, taken]);

  if (open.length === 0) {
    return <CountDoneDialog title="Cek Kuantitas" message={all.some((lot) => lot.hold) ? "Tidak ada lot lain yang menunggu cek kuantitas." : "Semua lot sudah dihitung."} onClose={onClose} onCloseAutoFocus={returnFocus} />;
  }
  if (!shown) return null;
  return (
    <CountLotDialog incoming={incoming}
      title="Cek Kuantitas" description="Periksa box, lalu catat box yang isinya berbeda. Setiap simpan mencatat satu lot." saveLabel="Simpan" keepsDraft
      lots={open} lot={shown} onLotChange={(changed) => { setTakenLot(null); setSlug(changed); }} next={next}
      startOf={countStartOf} recovery={recovery} reload={reload} onClose={onClose} waiting={waiting}
      notice={<QCFormError message={takenLot ? `Lot ${takenLot} sudah dihitung oleh pengguna lain. Isian lot itu tidak disimpan.` : undefined} />}
      bodyOf={(item) => ({ expected_version: incoming.version, expected_po_version: incoming.po.version, count_items: [item] })}
      onSaved={(after, version) => {
        setTakenLot(null);
        if (after === "held") return onClose();
        if (after === "stay") return setSaved({ slug: shown.slug, version });
        if (after === "close" || !next) return onFinish(shown.slug);
        setSaved({ slug: shown.slug, version });
        setSlug(next.slug);
      }}
    />
  );
}
