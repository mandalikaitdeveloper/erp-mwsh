import { useState } from "react";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";

/** The warning of a confirmed save whose list refetch failed: "<Objek> <SKU> tersimpan. Data terbaru gagal dimuat." */
export function savedRefreshFailedMessage(object: string, sku: string): string {
  return `${object} ${sku} tersimpan. Data terbaru gagal dimuat.`;
}

/**
 * The list refresh-failure notice, owned by one list container (its React state). A save form reports a
 * confirmed save whose refetch failed through `reportSavedRefreshFailed`. The notice replaces the generic list
 * error strip while it shows, so the screen never stacks two strips (DS-M07, `docs/DESIGN.md`).
 * Muat Ulang refetches and clears it on success. Logout unmounts the list, so the notice goes with it.
 */
export function useItemRefreshNotice(refetch: () => Promise<{ isError: boolean }>) {
  const [message, setMessage] = useState<string | null>(null);

  const retry = async () => {
    const result = await refetch();
    if (!result.isError) setMessage(null);
  };

  return {
    failed: message !== null,
    notice: message === null ? null : (
      <MutationOutcomeNotice description={message} actionLabel="Muat Ulang" onAction={() => void retry()} />
    ),
    reportSavedRefreshFailed: (saved: string) => setMessage(saved),
  };
}
