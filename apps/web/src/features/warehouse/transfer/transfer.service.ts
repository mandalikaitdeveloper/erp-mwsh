import { apiFetch } from "@/lib/api";
import type {
  QueryStockTransferDTO,
  QueryStockTransferItemOptionDTO,
  QueryStockTransferPrintDTO,
  QueryStockTransferWarehouseOptionDTO,
  RequestStockTransferActionDTO,
  RequestStockTransferDTO,
  RequestStockTransferPrepareDTO,
  RequestStockTransferReceiptDTO,
  RequestStockTransferResolutionDTO,
  RequestStockTransferReservationReductionDTO,
  ResponseStockTransferDTO,
  ResponseStockTransferItemOptionDTO,
  ResponseStockTransferListDTO,
  ResponseStockTransferPrintDataDTO,
  ResponseStockTransferWarehouseOptionDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";

const BASE = "/warehouse/transfer";
const slugPath = (slug: string, suffix = "") => `${BASE}/${encodeURIComponent(slug)}${suffix}`;
const post = <T>(path: string, body: object): Promise<T> => apiFetch<T>(path, { method: "POST", json: body });

export const list = (query: Partial<QueryStockTransferDTO> = {}): Promise<ResponseStockTransferListDTO> =>
  apiFetch<ResponseStockTransferListDTO>(BASE, { searchParams: query });

export const warehouseOptions = (query: QueryStockTransferWarehouseOptionDTO): Promise<ResponseStockTransferWarehouseOptionDTO[]> =>
  apiFetch<ResponseStockTransferWarehouseOptionDTO[]>(`${BASE}/warehouse-options`, { searchParams: query });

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
export const approveReceipt = (slug: string, receipt: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/receipts/${encodeURIComponent(receipt)}/approve`), body);
export const rejectReceipt = (slug: string, receipt: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/receipts/${encodeURIComponent(receipt)}/reject`), body);
export const resolveDifference = (slug: string, body: RequestStockTransferResolutionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, "/resolutions"), body);
export const confirmReturn = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/confirm`), body);
export const approveLoss = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/approve`), body);
export const rejectLoss = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/reject`), body);
export const cancelResolution = (slug: string, id: string, body: RequestStockTransferActionDTO): Promise<ResponseStockTransferDTO> => post(slugPath(slug, `/resolutions/${encodeURIComponent(id)}/cancel`), body);

export const reduceReservation = (slug: string, body: RequestStockTransferReservationReductionDTO, isCurrent?: () => boolean): Promise<ResponseStockTransferDTO> => apiFetch(slugPath(slug, "/reservation-reductions"), { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) });
