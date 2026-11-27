import { atom, useAtom } from "jotai";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import type { ItemListType } from "./components/item-labels";

/** A save that was confirmed while its list refetch failed (DS-M07). The list of its type shows it. */
export interface ItemRefreshFailure {
  type: ItemListType;
  message: string;
}

export const itemRefreshFailureAtom = atom<ItemRefreshFailure | null>(null);

/** The warning of a confirmed save whose list refetch failed: "<Objek> <SKU> tersimpan. Data terbaru gagal dimuat." */
export function savedRefreshFailedMessage(object: string, sku: string): string {
  return `${object} ${sku} tersimpan. Data terbaru gagal dimuat.`;
}

/**
 * The list refresh-failure notice of one list type. It replaces the generic list error strip while it shows,
 * so the screen never stacks two strips (DS-M07, `docs/DESIGN.md`). Muat Ulang refetches and clears it on success.
 */
export function useItemRefreshNotice(type: ItemListType, refetch: () => Promise<{ isError: boolean }>) {
  const [failure, setFailure] = useAtom(itemRefreshFailureAtom);
  const own = failure !== null && failure.type === type ? failure : null;

  const retry = async () => {
    const result = await refetch();
    if (!result.isError) setFailure(null);
  };

  return {
    failed: own !== null,
    notice: own === null ? null : (
      <MutationOutcomeNotice description={own.message} actionLabel="Muat Ulang" onAction={() => void retry()} />
    ),
  };
}
