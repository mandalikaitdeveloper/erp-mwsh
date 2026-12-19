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
};

/**
 * ui.md → Batch gate: "Keputusan Akhir" and "Tolak seluruh lot" wait for the supplier batch of the lot, which only
 * "Ubah Terima Fisik" changes (final-decision BR43; DS-M01: a section status is an `Alert`).
 */
export function SupplierBatchAlert({ alertRef, lotCode, onReload }: SupplierBatchAlertProps) {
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
        <span>Isi batch supplier {lotCode} lewat Ubah Terima Fisik sebelum keputusan akhir.</span>
        <Button type="button" variant="outline" size="sm" className="shrink-0 max-sm:h-11" disabled={reading} onClick={() => void readAgain()}>
          Muat Ulang
        </Button>
      </AlertDescription>
    </Alert>
  );
}
