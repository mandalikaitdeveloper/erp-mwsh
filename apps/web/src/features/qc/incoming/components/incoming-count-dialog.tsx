import { useEffect, useState } from "react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCFormError } from "@/features/qc/components/qc-ui";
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
  /** What happened to the lot that was shown before. It stays until the user acts. */
  const [notice, setNotice] = useState<string | null>(null);
  const [refusedLot, setRefusedLot] = useState<{ slug: string; lot_code: string } | null>(null);
  // A sent save keeps its lot until its answer is sure and shown, also when the Incoming already shows that lot as counted (FS12).
  const sentLot = attempt ? all.find((lot) => lot.slug === attempt.payload.lot.slug) ?? recovery.sentLot ?? undefined : undefined;
  // The next check of the same lot waits for the fresh Incoming, because each save changes its version.
  const waiting = saved !== null && (recovery.saved !== null || incoming.version < saved.version);
  // A released lot leaves the list at once. A Cek ulang keeps its lot.
  const left = (lot: { slug: string }) => waiting && lot.slug === saved.slug && slug !== saved.slug;
  // BR34: a held lot waits for its own follow-up, so it never stands in the list of the lots to count.
  const followed = all.find((lot) => lot.slug === slug && lot.countable && lot.hold && !left(lot));
  const toCount = all.filter((lot) => lot.countable && !lot.hold && !left(lot));
  const listed = followed ? [followed] : toCount;
  const open = sentLot && (attempt?.replay || !listed.some((lot) => lot.slug === sentLot.slug)) ? [sentLot] : listed;
  const shown = sentLot ?? open.find((lot) => lot.slug === slug);

  // The form lets a refused attempt go. Its lot can have left the Incoming, and then only this name is left (FS12).
  const refused = recovery.command.firstSendFailure ?? recovery.command.postReplayRejection;
  useEffect(() => {
    if (!refused) return;
    setRefusedLot(refused.attempt.payload.lot);
    // The new refusal replaces the message about an earlier lot.
    setNotice(null);
  }, [refused?.key]);

  // The shown lot left the list: another user counted it, or the Incoming has it no more. The dialog starts again on the next lot.
  const firstOpen = open[0]?.slug;
  const listedLot = all.find((lot) => lot.slug === slug);
  const taken = shown || !listedLot ? null : `Lot ${listedLot.lot_code} sudah dihitung oleh pengguna lain. Isian lot itu tidak disimpan.`;
  const gone = shown || listedLot || !refusedLot || refusedLot.slug !== slug ? null : `Lot ${refusedLot.lot_code} tidak ada lagi di daftar. Isian lot itu belum tersimpan. Periksa daftar lot di halaman Incoming.`;
  useEffect(() => {
    if (shown) return;
    // Without a next lot, the closing text shows the message.
    setNotice(gone ?? taken);
    if (firstOpen !== undefined) setSlug(firstOpen);
  }, [shown, firstOpen, taken, gone]);

  if (open.length === 0) {
    return <CountDoneDialog title="Cek Kuantitas" message={all.some((lot) => lot.hold) ? "Tidak ada lot lain yang menunggu cek kuantitas." : "Semua lot sudah dihitung."} refusal={notice}
      onClose={onClose} onCloseAutoFocus={returnFocus} />;
  }
  if (!shown) return null;
  return (
    <CountLotDialog incoming={incoming}
      title="Cek Kuantitas" description="Periksa box, lalu catat box yang isinya berbeda. Setiap simpan mencatat satu lot." saveLabel="Simpan" keepsDraft
      lots={open} lot={shown} onLotChange={(changed) => { setNotice(null); setSlug(changed); }}
      startOf={countStartOf} recovery={recovery} reload={reload} onClose={onClose} waiting={waiting}
      notice={<QCFormError message={notice ?? undefined} />}
      bodyOf={(item) => ({ expected_version: incoming.version, expected_po_version: incoming.po.version, count_items: [item] })}
      onSaved={(after, version) => {
        setNotice(null);
        setRefusedLot(null);
        if (after === "held") return onClose();
        if (after === "stay") return setSaved({ slug: shown.slug, version });
        onFinish(shown.slug);
      }}
    />
  );
}
