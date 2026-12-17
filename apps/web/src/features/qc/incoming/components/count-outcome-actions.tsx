import { Button } from "@/components/ui/button";
import type { QCCountOutcomeDTO } from "@erp/shared/enums";
import { QCFormError } from "../../components/qc-ui";

/** The footer of a count with a reject: each button saves the count with its outcome (final-decision BR4, BR5). */
export function CountOutcomeActions({ rechecksLeft, releasable, disabled, busy, onChoose, onClose }: {
  rechecksLeft: number;
  /** False: the count equals the HOLD before it, and the user has no release key (final-decision BR36). */
  releasable: boolean;
  disabled: boolean;
  busy: boolean;
  onChoose: (outcome: QCCountOutcomeDTO) => void;
  onClose: () => void;
}) {
  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={disabled || rechecksLeft === 0} onClick={() => onChoose("RECHECK")}>Ulangi Pengecekan (sisa {rechecksLeft})</Button>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChoose("HOLD")}>Hold</Button>
      <Button type="button" variant="success" size="sm" disabled={disabled || !releasable} onClick={() => onChoose("RELEASED")}>{busy ? "Menyimpan…" : "Release"}</Button>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>Tutup</Button>
    </>
  );
}

/** What each button does, and a refusal of the server for the chosen one. */
export function CountOutcomeHint({ error, releasable }: { error: string | undefined; releasable: boolean }) {
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground">
      <p><strong>Ulangi Pengecekan</strong>: hitungan masuk riwayat, stok tidak berubah, lalu lot dihitung lagi.</p>
      <p><strong>Hold</strong>: cek selesai, lot ditahan di Gudang QC, dan Berita Acara Kuantitas bisa diunduh.</p>
      <p><strong>Release</strong>: jumlah good diterima, dan Laporan Kuantitas mencatat barang yang kurang. Sesudah kedua cek selesai, lot menunggu keputusan rilis Kepala QC.</p>
      {!releasable && <p className="font-semibold text-foreground">Hasil hitung sama dengan hasil Hold, jadi Release hanya bisa dipilih Kepala QC.</p>}
      <QCFormError message={error} />
    </div>
  );
}
