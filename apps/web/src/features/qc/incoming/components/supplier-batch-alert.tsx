import { useState, type Ref } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type SupplierBatchAlertProps = {
  /** The dialog moves the focus here when a save waits for the batch (DS-O04). */
  alertRef: Ref<HTMLDivElement>;
  lotCode: string;
  /**
   * Reads the Incoming again. The page keeps the dialog and its entries through a failed read. The detail stays fresh for
   * minutes without a focus read, so a batch saved in another session shows only after this read (BR1-S2-02).
   */
  onReload: () => Promise<boolean>;
  /**
   * The last read of the batch failed, so the shown batch is no answer (FU04, BR2-F1). Leave it out when the dialog shows
   * a failed read in another notice already, such as the refresh cycle of "Tindak Lanjut Hold".
   */
  readFailed?: boolean;
};

/**
 * ui.md → Batch gate: "Keputusan Akhir" and "Tolak seluruh lot" wait for the supplier batch of the lot, which only
 * "Ubah Terima Fisik" changes (final-decision BR43; DS-M01: a section status is an `Alert`).
 */
export function SupplierBatchAlert({ alertRef, lotCode, onReload, readFailed = false }: SupplierBatchAlertProps) {
  const [reading, setReading] = useState(false);
  const readAgain = async () => {
    setReading(true);
    await onReload().catch(() => false);
    setReading(false);
  };
  return (
    <Alert variant="warning" tabIndex={-1} ref={alertRef}>
      <AlertTitle>Batch supplier belum diisi</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex flex-col gap-1">
          <span>Isi batch supplier {lotCode} lewat Ubah Terima Fisik sebelum keputusan akhir.</span>
          {readFailed && <span className="font-semibold">Data terbaru gagal dimuat. Coba lagi.</span>}
        </span>
        <Button type="button" variant="outline" size="sm" className="shrink-0 max-sm:h-11" disabled={reading} onClick={() => void readAgain()}>
          Muat Ulang
        </Button>
      </AlertDescription>
    </Alert>
  );
}
