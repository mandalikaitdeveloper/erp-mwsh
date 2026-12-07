import { useState } from "react";
import { useStore } from "jotai";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { keepPreviousData, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryQCHandoverDTO, ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { userQueries } from "@/features/user/user.queries";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { incomingQueries, qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import * as handoverService from "./handover.service";
import { handoverQueries, qcHandoverKeys } from "./handover.queries";
import { handoverDestinationOptions } from "./handover-forms";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;
type DecideVars = Vars<Parameters<typeof handoverService.approveQc>[1]>;

// Approval does not change a balance: refresh the queue and the detail only (contract §13).
const own = (slug: string) => [qcHandoverKeys.lists(), qcHandoverKeys.detail(slug)];
// Allocation and transfer also change the lot balances on the Incoming detail.
const withLots = (slug: string) => [...own(slug), qcIncomingKeys.all];
// A transfer out of or back into a QC lot also changes the PO "Dalam QC" quantity (in_qc_qty).
const transferred = (slug: string) => [...withLots(slug), purchasePoKeys.all];

export function useHandoverList(query: Partial<QueryQCHandoverDTO>) {
  return useQuery(handoverQueries.list(query));
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useHandoverDetail(slug: string | undefined) {
  return useQuery({
    ...handoverQueries.detail(slug ?? ""),
    queryFn: slug ? handoverQueries.detail(slug).queryFn : skipToken,
  });
}

type SurrenderOption = { value: string; label: string; description: string };

// Surrendering officer choices for the RM receipt; the value is the account id (P1 clarification).
// The user list needs user:read; without it the choices are the approval actors of the document.
// The API searches the accounts (one page of 100), so an account after the first page is found by a search.
export function useQCSurrenderOptions({ enabled, canReadUsers, search, selected, approvals }: {
  enabled: boolean;
  canReadUsers: boolean;
  search: string;
  // The chosen account id. A later search can leave it out of the page, so pick() keeps its option.
  selected: string;
  approvals: ReadonlyArray<{ actor: { id: string; email: string; name: string } }>;
}) {
  const [picked, setPicked] = useState<SurrenderOption | null>(null);
  const query = { status: "ACTIVE" as const, search: search || undefined, take: 100 };
  const users = useQuery({
    ...userQueries.list(query),
    queryFn: enabled && canReadUsers ? userQueries.list(query).queryFn : skipToken,
    // Keep the last page on screen while the next search loads.
    placeholderData: keepPreviousData,
  });
  const found: SurrenderOption[] = canReadUsers
    ? (users.data?.items ?? []).map((user) => ({
      value: user.id,
      label: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "),
      description: user.email,
    }))
    : [...new Map(approvals.map(({ actor }) => [actor.id, { value: actor.id, label: actor.name, description: actor.email }])).values()];
  const kept = picked && picked.value === selected && !found.some((option) => option.value === selected) ? [picked] : [];
  const pick = (value: string) => setPicked(found.find((option) => option.value === value) ?? null);
  return { options: [...kept, ...found], isLoading: users.isLoading, pick };
}

// Current lot versions for a handover request, from the Incoming detail of each row. query gives
// a fresh cached detail and refetches one that a 409 reload marked stale, so a retry sends the version
// that the API checks.
export function useHandoverLotVersions() {
  const queryClient = useQueryClient();
  const store = useStore();
  return async (incomingSlugs: readonly string[]): Promise<Map<string, number>> => {
    const currentScope = () => authScopeFromStore(store);
    const scope = currentScope();
    const details = await Promise.all([...new Set(incomingSlugs)].map((slug) =>
      queryClient.query(incomingQueries.detail(slug, scope, currentScope))));
    return new Map(details.flatMap((detail) => (detail.items ?? []).flatMap((item) => item.lots.map((lot) => [lot.slug, lot.version] as const))));
  };
}

export function useHandoverPrintData(slug: string | undefined) {
  return useQuery({
    ...handoverQueries.printData(slug ?? ""),
    queryFn: slug ? handoverQueries.printData(slug).queryFn : skipToken,
  });
}

export function useHandoverCreate() {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.create>[0]>>({
    mutationFn: (body, idempotency_key) => handoverService.create({ ...body, idempotency_key }),
    invalidates: () => [qcHandoverKeys.lists(), qcIncomingKeys.all],
    // The lot versions come from the Incoming detail.
    reloads: () => [qcIncomingKeys.all],
  });
}

export function useHandoverEdit(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    // The lot versions come from the Incoming details (useHandoverLotVersions).
    reloads: () => withLots(slug),
  });
}

export function useHandoverSubmit(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.submit>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.submit(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverApproveQC(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, DecideVars>({
    mutationFn: (body, idempotency_key) => handoverService.approveQc(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverApproveRM(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, DecideVars>({
    mutationFn: (body, idempotency_key) => handoverService.approveRm(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

// Rejects the active stage; the API requires the approval key of that stage. A rejection releases
// the GOOD allocation, so the lot balances change.
export function useHandoverReject(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.reject>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.reject(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverReceive(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.receive>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.receive(slug, { ...body, idempotency_key }),
    invalidates: () => transferred(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useHandoverCancel(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverReverse(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.reverse>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => transferred(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

// "Gudang Tujuan" options (receipt flow BR7, BR8): STANDARD RM warehouses, and STANDARD FG warehouses only when every lot is a
// paired "Kertas Tester". skipToken (not enabled) blocks the request without warehouse:read or while the editor is closed;
// `carried` keeps the destination of the saved document or the pre-release lot selectable.
const destinationQuery = (type: "RAW_MATERIAL" | "FINISH_GOODS") => ({ type, stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" }) as const;
export function useHandoverDestinationOptions({ enabled, canReadWarehouse, allowFg, carried }: {
  enabled: boolean;
  canReadWarehouse: boolean;
  allowFg: boolean;
  carried: { slug: string; name: string } | null;
}) {
  const rmQuery = warehouseQueries.list(destinationQuery("RAW_MATERIAL"));
  const fgQuery = warehouseQueries.list(destinationQuery("FINISH_GOODS"));
  const rm = useQuery({ ...rmQuery, queryFn: enabled && canReadWarehouse ? rmQuery.queryFn : skipToken });
  const fg = useQuery({ ...fgQuery, queryFn: enabled && canReadWarehouse && allowFg ? fgQuery.queryFn : skipToken });
  const loaded = canReadWarehouse && rm.isSuccess && (!allowFg || fg.isSuccess);
  const options = handoverDestinationOptions({ rm: rm.data?.items ?? [], fg: fg.data?.items ?? [], allowFg, carried, listsKnown: loaded });
  return {
    options,
    isLoading: rm.isLoading || fg.isLoading,
    emptyMessage: !enabled || (canReadWarehouse && !loaded) || options.length > 0 ? null : "Tidak ada gudang tujuan yang cocok untuk lot ini.",
  };
}
