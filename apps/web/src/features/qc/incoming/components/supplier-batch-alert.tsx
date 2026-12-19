import type { Ref } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type SupplierBatchAlertProps = {
  /** The dialog moves the focus here when a save waits for the batch (DS-O04). */
  alertRef: Ref<HTMLDivElement>;
  lotCode: string;
};

/**
 * ui.md → Batch gate: "Keputusan Akhir" and "Tolak seluruh lot" wait for the supplier batch of the lot, which only
 * "Ubah Terima Fisik" changes (final-decision BR43; DS-M01: a section status is an `Alert`).
 */
export function SupplierBatchAlert({ alertRef, lotCode }: SupplierBatchAlertProps) {
  return (
    <Alert variant="warning" tabIndex={-1} ref={alertRef}>
      <AlertTitle>Batch supplier belum diisi</AlertTitle>
      <AlertDescription>Isi batch supplier {lotCode} lewat Ubah Terima Fisik sebelum keputusan akhir.</AlertDescription>
    </Alert>
  );
}
