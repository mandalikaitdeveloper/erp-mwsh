import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import * as incomingService from "./incoming.service";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { useQCMutation } from "./qc-mutation";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;

// Allocation, receipt, and count change the PO: detail, list, open lines, and RM planning (contract §13).
const PURCHASE_KEYS = [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all];
const own = (slug: string) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)];

// enabled false (a closed picker dialog) sends no request.
export function useIncomingList(query: Partial<QueryQCIncomingDTO>, enabled = true) {
  return useQuery({ ...incomingQueries.list(query), queryFn: enabled ? incomingQueries.list(query).queryFn : skipToken });
}

// QC warehouse choices for a new arrival. The warehouse master needs warehouse:read; without it the
// choices are the distinct QC warehouses of recent Incoming documents. No request while disabled.
const QC_WAREHOUSE_QUERY = { stock_role: "QC_INCOMING", take: 100, sortBy: "name", sortOrder: "asc" } as const;
const RECENT_QUERY = { take: 100 };
export function useQCWarehouseOptions({ enabled, canReadWarehouse }: { enabled: boolean; canReadWarehouse: boolean }) {
  const master = useQuery({
    ...warehouseQueries.list(QC_WAREHOUSE_QUERY),
    queryFn: enabled && canReadWarehouse ? warehouseQueries.list(QC_WAREHOUSE_QUERY).queryFn : skipToken,
  });
  const recent = useQuery({
    ...incomingQueries.list(RECENT_QUERY),
    queryFn: enabled && !canReadWarehouse ? incomingQueries.list(RECENT_QUERY).queryFn : skipToken,
  });
  const source = canReadWarehouse
    ? (master.data?.items ?? [])
    : (recent.data?.items ?? []).map((incoming) => incoming.qc_warehouse);
  const options = [...new Map(source.map(({ slug, name }) => [slug, { value: slug, label: name }])).values()];
  // Only a loaded empty list gets a message. Without warehouse:read the role sees only the QC
  // warehouses of recent Incoming documents, so the message names that access.
  const loaded = canReadWarehouse ? master.isSuccess : recent.isSuccess;
  const emptyMessage = !enabled || !loaded || options.length > 0
    ? null
    : canReadWarehouse
      ? "Belum ada gudang dengan peran QC Incoming. Minta admin gudang menambahkannya."
      : "Belum ada gudang QC yang dapat dipilih. Role Anda perlu akses baca gudang (warehouse:read); hubungi admin.";
  return { options, isLoading: master.isLoading || recent.isLoading, emptyMessage };
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useIncomingDetail(slug: string | undefined) {
  return useQuery({
    ...incomingQueries.detail(slug ?? ""),
    queryFn: slug ? incomingQueries.detail(slug).queryFn : skipToken,
  });
}

// The files are part of the payload for the key (FS10): the dialog gives each chosen file a selection id, so a
// file added, removed, or chosen again makes a new key. The key goes into the multipart payload.
type CreateInput = Parameters<typeof incomingService.create>[0];
export function useIncomingCreate() {
  return useQCMutation<ResponseQCIncomingDTO, Omit<CreateInput, "payload"> & { payload: Vars<CreateInput["payload"]> }>({
    mutationFn: (input, idempotency_key) => incomingService.create({ ...input, payload: { ...input.payload, idempotency_key } }),
    invalidates: () => [qcIncomingKeys.lists(), ...PURCHASE_KEYS],
    reloads: (input) => [purchasePoKeys.detail(input.payload.po_slug)],
  });
}

export function useIncomingEdit(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}

export function useIncomingReceive(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.receive>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.receive(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCount(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.count>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.count(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

// HOLD to GOOD/REJECT changes stock conditions only; the PO coverage stays the same.
export function useIncomingDecide(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.decide>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.decide(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCorrect(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.correct>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.correct(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCancel(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}
