import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { QueryQCPenyerahanDTO, QueryQCPenyerahanLotDTO, ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { incomingQueries } from "../incoming/incoming.queries";
import { renderBaHoldPrint } from "../incoming/prints/ba-hold-print";
import { useActionLotPrint } from "../incoming/use.lot-print";
import { findHold } from "./penyerahan-hold";
import { penyerahanQueries } from "./penyerahan.queries";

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
