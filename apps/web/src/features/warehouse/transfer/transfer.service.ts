import { apiFetch } from "@/lib/api";
import type {
  QueryStockTransferDTO,
  QueryStockTransferItemOptionDTO,
  QueryStockTransferOutletItemOptionDTO,
  QueryStockTransferOutletWarehouseOptionDTO,
  QueryStockTransferPrintDTO,
  QueryStockTransferWarehouseOptionDTO,
  RequestStockTransferActionDTO,
  RequestStockTransferDTO,
  RequestStockTransferOutletReceiptDTO,
  RequestStockTransferPrepareDTO,
  RequestStockTransferReceiptDTO,
  RequestStockTransferResolutionDTO,
  RequestStockTransferReservationReductionDTO,
  ResponseStockTransferDestinationOptionDTO,
  ResponseStockTransferDTO,
  ResponseStockTransferItemOptionDTO,
  ResponseStockTransferListDTO,
  ResponseStockTransferOutletItemOptionDTO,
  ResponseStockTransferOutletWarehouseOptionDTO,
  ResponseStockTransferPrintDataDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";

const BASE = "/warehouse/transfer";
const slugPath = (slug: string, suffix = "") => `${BASE}/${encodeURIComponent(slug)}${suffix}`;
const post = <T>(path: string, body: object): Promise<T> => apiFetch<T>(path, { method: "POST", json: body });

export const list = (query: Partial<QueryStockTransferDTO> = {}): Promise<ResponseStockTransferListDTO> =>
  apiFetch<ResponseStockTransferListDTO>(BASE, { searchParams: query });

// `purpose=destination` also lists the outlets that the source Warehouse supplies, with `route: "OUTLET"` (S7f, BR77).
export const warehouseOptions = (query: QueryStockTransferWarehouseOptionDTO): Promise<ResponseStockTransferDestinationOptionDTO[]> =>
  apiFetch<ResponseStockTransferDestinationOptionDTO[]>(`${BASE}/warehouse-options`, { searchParams: query });

// The Warehouses that supply one outlet: the "Tujuan" of a Retur (S7f, BR78).
export const outletWarehouseOptions = (query: QueryStockTransferOutletWarehouseOptionDTO): Promise<ResponseStockTransferOutletWarehouseOptionDTO[]> =>
  apiFetch<ResponseStockTransferOutletWarehouseOptionDTO[]>(`${BASE}/outlet-warehouse-options`, { searchParams: query });

// FG items with RETURN Sisa at the source outlet of a Retur (S7f, BR78).
export const outletItemOptions = (query: QueryStockTransferOutletItemOptionDTO): Promise<ResponseStockTransferOutletItemOptionDTO[]> =>
  apiFetch<ResponseStockTransferOutletItemOptionDTO[]>(`${BASE}/outlet-item-options`, { searchParams: query });

export const itemOptions = (query: QueryStockTransferItemOptionDTO): Promise<ResponseStockTransferItemOptionDTO[]> =>
  apiFetch<ResponseStockTransferItemOptionDTO[]>(`${BASE}/item-options`, { searchParams: query });

export const detail = (slug: string): Promise<ResponseStockTransferDTO> =>
  apiFetch<ResponseStockTransferDTO>(slugPath(slug));

export const printData = (slug: string, query: QueryStockTransferPrintDTO): Promise<ResponseStockTransferPrintDataDTO> =>
  apiFetch<ResponseStockTransferPrintDataDTO>(slugPath(slug, "/print"), { searchParams: query });

export const create = (body: RequestStockTransferDTO, isCurrent?: () => boolean): Promise<ResponseStockTransferDTO> => apiFetch(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) });
export const edit = (slug: string, body: RequestStockTransferDTO, isCurrent?: () => boolean): Promise<ResponseStockTransferDTO> =>
  apiFetch<ResponseStockTransferDTO>(slugPath(slug), { method: "PUT", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) });

export const submit = (slug: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/submit"), body);
export const requestSend = (slug: string, body: RequestStockTransferPrepareDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/request-send"), body);
export const approveSend = (slug: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/approve"), body);
export const rejectSend = (slug: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/reject"), body);
export const cancel = (slug: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/cancel"), body);
export const prepare = (slug: string, body: RequestStockTransferPrepareDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/prepare"), body);
export const send = (slug: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/send"), body);
export const receive = (slug: string, body: RequestStockTransferReceiptDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/receipts"), body);
// One-step receipt of a Kiriman at the outlet, with no approval (S7f, BR77). An S11 write: a lost answer is uncertain (FS12).
export const outletReceipt = (slug: string, body: RequestStockTransferOutletReceiptDTO, isCurrent?: () => boolean): Promise<ResponseStockTransferDTO> =>
  apiFetch(slugPath(slug, "/outlet-receipt"), { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) });
export const approveReceipt = (slug: string, receipt: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/receipts/${encodeURIComponent(receipt)}/approve`), body);
export const rejectReceipt = (slug: string, receipt: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/receipts/${encodeURIComponent(receipt)}/reject`), body);
export const resolveDifference = (slug: string, body: RequestStockTransferResolutionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/resolutions"), body);
export const confirmReturn = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/confirm`), body);
export const approveLoss = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/approve`), body);
export const rejectLoss = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/reject`), body);
export const cancelResolution = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/cancel`), body);

export const reduceReservation = (slug: string, body: RequestStockTransferReservationReductionDTO, isCurrent?: () => boolean): Promise<ResponseStockTransferDTO> => apiFetch(slugPath(slug, "/reservation-reductions"), { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) });
