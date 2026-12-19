import type { Ref } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * ui.md → Batch gate: "Keputusan Akhir" and "Tolak seluruh lot" wait for the supplier batch of the lot, which only
 * "Ubah Terima Fisik" changes (final-decision BR43; DS-M01: a section status is an `Alert`).
 */
export function SupplierBatchAlert({ alertRef, lotCode }: { alertRef: Ref<HTMLDivElement>; lotCode: string }) {
  return (
    <Alert variant="warning" tabIndex={-1} ref={alertRef}>
      <AlertTitle>Batch supplier belum diisi</AlertTitle>
      <AlertDescription>Isi batch supplier {lotCode} lewat Ubah Terima Fisik sebelum keputusan akhir.</AlertDescription>
    </Alert>
  );
}
