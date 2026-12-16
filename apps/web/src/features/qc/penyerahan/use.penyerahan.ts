import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSetAtom, useStore } from "jotai";
import type {
  QueryQCPenyerahanDTO, QueryQCPenyerahanLotDTO, RequestQCPenyerahanDTO, ResponseQCPenyerahanDTO, ResponseQCPenyerahanLotDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { invalidateAllFGStockCaches } from "@/features/inventory/fg/stock/reject/use.reject";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { notificationAtom } from "@/shared/store";
import { incomingQueries, qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import { renderBaHoldPrint } from "../incoming/prints/ba-hold-print";
import { useActionLotPrint } from "../incoming/use.lot-print";
import { qcSessionAtom, type QCSession } from "../use.qc-session";
import { findHold } from "./penyerahan-hold";
import * as penyerahanService from "./penyerahan.service";
import { penyerahanQueries, qcPenyerahanKeys } from "./penyerahan.queries";

export const usePenyerahanLots = (query: Partial<QueryQCPenyerahanLotDTO>) => useQuery(penyerahanQueries.lots(query));
export const usePenyerahanList = (query: Partial<QueryQCPenyerahanDTO>) => useQuery(penyerahanQueries.list(query));
export const usePenyerahanDetail = (slug: string) => useQuery(penyerahanQueries.detail(slug));

/** "Unduh BA" of a HOLD row (BR14). The row has only its number, so the print reads the Incoming of the lot. */
export function useActionBaPrint() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  const { print, isPending } = useActionLotPrint();
  const printBa = ({ incoming, slug, hold }: ResponseQCPenyerahanLotDTO) =>
    print(async () => {
      const detail = await client.query({ ...incomingQueries.detail(incoming.slug, scope, () => authScopeFromStore(store)), staleTime: 0 });
      const found = hold ? findHold(detail, slug, hold.decision_slug) : undefined;
      if (!found) throw new ApiClientError(404, "BA tidak ditemukan. Muat ulang daftar.");
      return renderBaHoldPrint({ incoming: detail, ...found });
    });
  return { printBa, isPending };
}

// A Penyerahan moves stock out of Gudang QC, and its reversal moves it back: the lots, both stocks, and the PO change.
const MOVED = [qcPenyerahanKeys.all, qcIncomingKeys.all, purchasePoKeys.all];
const refreshStocks = (client: QueryClient) => Promise.all([invalidateAllRMStockCaches(client), invalidateAllFGStockCaches(client)]);

// Refusals that the server gives only after its replay check, under the locks: the first send did not commit either. A refusal
// that can pass later, such as a stock opname, is not here: the first request can still wait for a lock.
const POST_REPLAY_CODES = ["STALE_VERSION", "QC_STATE_INVALID", "QC_DESTINATION_MISMATCH", "QC_FG_QTY_NOT_WHOLE", "VALIDATION_ERROR", "WAREHOUSE_ARCHIVED",
  "WAREHOUSE_STOCK_ROLE_INVALID", "FG_PAIR_INVALID"] as const;

export type HandOverPayload = Omit<RequestQCPenyerahanDTO, "idempotency_key">;

/** "Serahkan" (FS10, FS12). The page owns the attempt, so its key and lines outlive the dialog (L472). */
export function usePenyerahanCreate() {
  const slot = useCommandAttemptSlot<HandOverPayload, QCSession, "create">();
  const client = useQueryClient();
  const store = useStore();
  const notify = useSetAtom(notificationAtom);
  const command = useCommandOutcome<HandOverPayload, ResponseQCPenyerahanDTO, QCSession, "create">({
    slot,
    target: "create",
    readIdentity: () => store.get(qcSessionAtom),
    execute: async (payload, idempotency_key, isCurrent) => {
      const saved = await penyerahanService.create({ ...payload, idempotency_key }, isCurrent);
      notify({ title: `Penyerahan ${saved.handover_number} tersimpan`, message: "" });
      return saved;
    },
    postReplayCodes: POST_REPLAY_CODES,
    onCommit: () => {
      for (const queryKey of MOVED) void client.invalidateQueries({ queryKey });
      void refreshStocks(client);
    },
  });
  // A queued send cannot leave the slot of a closed page.
  useEffect(() => () => {
    const attempt = slot.get();
    if (attempt) slot.release(attempt.key);
  }, [slot.get, slot.release]);

  return {
    command,
    /** "Periksa Data": reads both lists again. A document that is missing there proves nothing yet. */
    check: () => client.invalidateQueries({ queryKey: qcPenyerahanKeys.all }),
    /** The lots as they are now. A lot that left the list has nothing left to hand over. */
    readLots: async (rows: readonly ResponseQCPenyerahanLotDTO[]): Promise<ResponseQCPenyerahanLotDTO[]> => {
      const fresh = await Promise.all(rows.map(async (row) => {
        const { items } = await client.query({ ...penyerahanQueries.lots({ search: row.lot_code }), staleTime: 0 });
        return items.find(({ slug }) => slug === row.slug) ?? { ...row, available_qty: 0 };
      }));
      void client.invalidateQueries({ queryKey: qcPenyerahanKeys.lots() });
      return fresh;
    },
  };
}
export type PenyerahanCreate = ReturnType<typeof usePenyerahanCreate>;

const REVERSE_UNSURE = "Status pembatalan belum pasti. Tekan Batalkan Penyerahan lagi untuk memastikan; stok tidak bergerak dua kali.";

/** "Batalkan Penyerahan" (BR19). The same reason sends the same key again, so a second try after a lost answer is safe (FS10). */
export function useActionPenyerahanReverse(slug: string) {
  const mutation = useQCMutation<ResponseQCPenyerahanDTO, Omit<Parameters<typeof penyerahanService.reverse>[1], "idempotency_key">>({
    mutationFn: (body, idempotency_key) => penyerahanService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => MOVED,
    alsoInvalidate: refreshStocks,
    reloads: () => [qcPenyerahanKeys.detail(slug)],
  });
  return async (body: Parameters<typeof mutation.mutateAsync>[0]) => {
    try {
      return await mutation.mutateAsync(body);
    } catch (error) {
      if (classifyMutationOutcome(error) === "uncertain") throw new Error(REVERSE_UNSURE);
      throw error;
    }
  };
}
