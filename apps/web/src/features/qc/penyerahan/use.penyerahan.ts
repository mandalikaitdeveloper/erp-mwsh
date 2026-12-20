import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import {
  QC_PENYERAHAN_MAX_LOTS_READ,
  type QueryQCPenyerahanDTO, type QueryQCPenyerahanLotDTO, type RequestQCPenyerahanDTO, type RequestQCPenyerahanReceiveDTO,
  type RequestQCPenyerahanReverseDTO,
  type ResponseQCPenyerahanDTO, type ResponseQCPenyerahanLotDTO, type ResponseQCPenyerahanLotListDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { invalidateAllFGStockCaches } from "@/features/inventory/fg/stock/reject/use.reject";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { incomingQueries, qcIncomingKeys } from "../incoming/incoming.queries";
import { renderCountPrint } from "../incoming/prints/count-report-print";
import { renderQualityReportPrint } from "../incoming/prints/quality-report-print";
import { useBaHoldRender } from "../incoming/use.ba-hold-print";
import { useActionLotPrint } from "../incoming/use.lot-print";
import { useBaUploadPart } from "../incoming/use.ba-upload";
import { useQCCommand } from "../use.qc-command";
import { findLot, type RowHold } from "./penyerahan-hold";
import type { PenyerahanSearch, ReadySearch } from "./penyerahan-search";
import * as penyerahanService from "./penyerahan.service";
import { penyerahanQueries, qcPenyerahanKeys } from "./penyerahan.queries";

export const usePenyerahanLots = (query: Partial<QueryQCPenyerahanLotDTO>) => useQuery(penyerahanQueries.lots(query));
export const usePenyerahanList = (query: Partial<QueryQCPenyerahanDTO>) => useQuery(penyerahanQueries.list(query));
export const usePenyerahanDetail = (slug: string) => useQuery(penyerahanQueries.detail(slug));

/** "Unduh BA" of one HOLD of a row (BR14). The row has only its number, so the print reads the Incoming of the lot. */
export function useActionBaPrint() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  const { print, isPending } = useActionLotPrint();
  const renderBaHold = useBaHoldRender();
  const printBa = ({ incoming, slug }: ResponseQCPenyerahanLotDTO, hold: RowHold) =>
    print(async () => {
      const detail = await client.query({ ...incomingQueries.detail(incoming.slug, scope, () => authScopeFromStore(store)), staleTime: 0 });
      const found = findLot(detail, slug);
      const count = found?.lot.counts.find((entry) => entry.slug === hold.slug);
      if (found && count) return renderCountPrint({ incoming: detail, ...found, count });
      const decision = found?.lot.decisions.find((entry) => entry.slug === hold.slug);
      if (!found || !decision) throw new ApiClientError(404, "BA tidak ditemukan. Muat ulang daftar.");
      return renderBaHold({ incoming: detail, ...found, hold: decision });
    });
  return { printBa, isPending };
}

/** "Laporan" of a row: the print reads the Incoming of the lot, so it shows the newest result of the check. */
export function useActionReportPrint() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  const { print, isPending } = useActionLotPrint();
  const printReport = ({ incoming, slug }: ResponseQCPenyerahanLotDTO, report: "quality" | "count") =>
    print(async () => {
      const detail = await client.query({ ...incomingQueries.detail(incoming.slug, scope, () => authScopeFromStore(store)), staleTime: 0 });
      const found = findLot(detail, slug);
      if (!found) throw new ApiClientError(404, "Lot tidak ditemukan. Muat ulang daftar.");
      if (report === "quality") return renderQualityReportPrint({ incoming: detail, ...found });
      const count = found.lot.counts.filter((entry) => entry.outcome === "RELEASED" && !entry.reversed).at(-1);
      if (!count) throw new ApiClientError(404, "Laporan Kuantitas belum ada karena cek kuantitas lot ini belum di-release.");
      return renderCountPrint({ incoming: detail, ...found, count });
    });
  return { printReport, isPending };
}

// A Penyerahan reserves stock in Gudang QC, its receipt moves it, and a reversal gives it back: the lots, both stocks, and the PO change.
const MOVED = [qcPenyerahanKeys.all, qcIncomingKeys.all, purchasePoKeys.all];
const refreshStocks = (client: QueryClient) => Promise.all([invalidateAllRMStockCaches(client), invalidateAllFGStockCaches(client)]);

// Refusals that the server gives only after its replay check, under the locks: the first send did not commit either. A refusal
// that can pass later, such as a stock opname, an archived warehouse, or a missing FG pair, is not here: the first request can still wait for a lock. A field error
// (422 VALIDATION_ERROR) is not here either, because the body check raises it before the replay check.
const POST_REPLAY_CODES = ["STALE_VERSION", "QC_STATE_INVALID", "QC_DESTINATION_MISMATCH", "QC_FG_QTY_NOT_WHOLE"] as const;

export type HandOverPayload = Omit<RequestQCPenyerahanDTO, "idempotency_key">;

/** "Serahkan" (FS10, FS12). The page owns the attempt, so its key and lines outlive the dialog (L472). */
export function usePenyerahanCreate() {
  const client = useQueryClient();
  // No read of this page must show the document: the page opens its detail, which reads fresh.
  const create = useQCCommand<HandOverPayload, ResponseQCPenyerahanDTO>({
    target: "create",
    send: (payload, idempotency_key, isCurrent) => penyerahanService.create({ ...payload, idempotency_key }, isCurrent),
    postReplayCodes: POST_REPLAY_CODES,
    savedTitle: ({ handover_number }) => `Penyerahan ${handover_number} tersimpan`,
    onCommit: () => {
      for (const queryKey of MOVED) void client.invalidateQueries({ queryKey });
      void refreshStocks(client);
    },
  });
  return {
    ...create,
    /** "Periksa Data": reads both lists again. A document that is missing there proves nothing yet. */
    check: () => client.invalidateQueries({ queryKey: qcPenyerahanKeys.all }),
    /** The lots as they are now. A lot that left the list has nothing left to hand over. */
    readLots: async (rows: readonly ResponseQCPenyerahanLotDTO[]): Promise<ResponseQCPenyerahanLotDTO[]> => {
      const take = QC_PENYERAHAN_MAX_LOTS_READ;
      const parts = Array.from({ length: Math.ceil(rows.length / take) }, (_value, part) => rows.slice(part * take, (part + 1) * take));
      const lists = await Promise.all(parts.map((part) => client.query({ ...penyerahanQueries.lots({ lots: part.map(({ slug }) => slug).join(","), take }), staleTime: 0 })));
      const now = new Map(lists.flatMap(({ items }) => items).map((item) => [item.slug, item]));
      void client.invalidateQueries({ queryKey: qcPenyerahanKeys.lots() });
      return rows.map((row) => now.get(row.slug) ?? { ...row, available_qty: 0 });
    },
  };
}
export type PenyerahanCreate = ReturnType<typeof usePenyerahanCreate>;

const lotsKey = ({ tab: _tab, ...query }: ReadySearch) => qcPenyerahanKeys.lotList(query);

/** "Unggah BA" of the list. The search is the one of the open tab; the history shows no HOLD. */
export function usePenyerahanBaUpload(search: PenyerahanSearch) {
  const shown = search.tab === "ready" ? [lotsKey(search)] : [];
  return useBaUploadPart({
    refreshQueryKeys: shown,
    readVersion: (client, holdSlug) =>
      shown.flatMap((queryKey) => client.getQueryData<ResponseQCPenyerahanLotListDTO>(queryKey)?.items ?? []).find(({ holds }) => holds.some(({ slug }) => slug === holdSlug))?.version,
  });
}

export type ReceivePayload = Omit<RequestQCPenyerahanReceiveDTO, "idempotency_key">;
// The reads that a receipt or a reversal changes, besides the document itself.
const refreshMoved = (client: QueryClient) => {
  for (const queryKey of [qcPenyerahanKeys.lots(), qcPenyerahanKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all]) void client.invalidateQueries({ queryKey });
  void refreshStocks(client);
};

/** "Terima" of the warehouse (final-decision BR38, FS10, FS12). The detail page owns the attempt. */
export function usePenyerahanReceive(slug: string) {
  return useQCCommand<ReceivePayload, ResponseQCPenyerahanDTO>({
    target: slug,
    send: (payload, idempotency_key, isCurrent, target) => penyerahanService.receive(target, { ...payload, idempotency_key }, isCurrent),
    postReplayCodes: ["STALE_VERSION", "QC_STATE_INVALID", "QC_RECEIVER_INVALID", "QC_FG_QTY_NOT_WHOLE"],
    refreshQueryKeys: [qcPenyerahanKeys.detail(slug)],
    savedTitle: ({ handover_number, status }) => `Penyerahan ${handover_number} ${status === "REJECTED" ? "ditolak" : "diterima"}`,
    onCommit: refreshMoved,
  });
}
export type PenyerahanReceive = ReturnType<typeof usePenyerahanReceive>;

export type ReversePayload = Omit<RequestQCPenyerahanReverseDTO, "idempotency_key">;

/** "Batalkan Penyerahan" (BR19, FS10, FS12). The detail page owns the attempt. */
export function usePenyerahanReverse(slug: string) {
  return useQCCommand<ReversePayload, ResponseQCPenyerahanDTO>({
    target: slug,
    send: (payload, idempotency_key, isCurrent, target) => penyerahanService.reverse(target, { ...payload, idempotency_key }, isCurrent),
    // Both follow from the version or the status of the document, and neither goes back.
    postReplayCodes: ["STALE_VERSION", "QC_STATE_INVALID"],
    refreshQueryKeys: [qcPenyerahanKeys.detail(slug)],
    savedTitle: ({ handover_number }) => `Penyerahan ${handover_number} dibatalkan`,
    onCommit: refreshMoved,
  });
}
export type PenyerahanReverse = ReturnType<typeof usePenyerahanReverse>;
