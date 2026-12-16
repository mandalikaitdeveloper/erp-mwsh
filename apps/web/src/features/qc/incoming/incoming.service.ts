import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import {
  ResponsePurchaseTrackingDestinationWarehouseListSchema,
  type ResponsePurchaseTrackingDestinationWarehouseListDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import {
  QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
  QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSamplingPlansSchema,
  ResponseQCIncomingDetailSchema,
  type QCIncomingCountItemInputDTO,
  type QCIncomingDecisionItemInputDTO,
  type QCIncomingItemInputDTO,
  type QueryQCIncomingDTO,
  type RequestQCIncomingDTO,
  type ResponseQCIncomingDetailDTO,
  type ResponseQCIncomingDTO,
  type ResponseQCIncomingSamplingPlansDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { parseQCResponse } from "./qc-response";

const BASE = "/qc/incoming";
const INVALID = "Respons QC Incoming tidak valid. Coba lagi.";

const path = (slug: string, action?: string): string => `${BASE}/${encodeURIComponent(slug)}${action ? `/${action}` : ""}`;
const post = async (url: string, body: object, method: "POST" | "PATCH" = "POST"): Promise<ResponseQCIncomingDetailDTO> =>
  parseQCResponse(ResponseQCIncomingDetailSchema, await apiFetch<unknown>(url, { method, json: body }), INVALID);

export const list = async (
  query: Partial<QueryQCIncomingDTO> = {},
): Promise<PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>> =>
  parseQCResponse(ResponseQCIncomingListSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

// Destination choices of Terima Fisik (BR14). Needs qc:incoming:receive only (FS01-B1); the same list as the Tandai Tiba lookup.
export const destinationWarehouses = async (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
  parseQCResponse(ResponsePurchaseTrackingDestinationWarehouseListSchema, await apiFetch<unknown>(`${BASE}/destination-warehouses`), INVALID);

export const detail = async (slug: string, isCurrent: () => boolean): Promise<ResponseQCIncomingDetailDTO> =>
  parseQCResponse(ResponseQCIncomingDetailSchema, await apiFetch<unknown>(path(slug), { isCurrent }), INVALID);

// The plan of each decidable lot from one PUBLISHED version that the user chose (sampling-standard-simplify BR12).
export const samplingPlans = async (slug: string, standard: string, isCurrent: () => boolean): Promise<ResponseQCIncomingSamplingPlansDTO> =>
  parseQCResponse(
    ResponseQCIncomingSamplingPlansSchema,
    await apiFetch<unknown>(path(slug, "sampling-plans"), { searchParams: { standard }, isCurrent }),
    INVALID,
  );

// Request bodies follow the field picks of apps/api qc/incoming/incoming.route.ts.
export const edit = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "sj_number" | "sj_date" | "qc_warehouse_slug" | "notes">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { items?: Array<Required<Pick<QCIncomingItemInputDTO, "po_item_slug" | "sj_qty">>> },
): Promise<ResponseQCIncomingDetailDTO> => post(path(slug), body, "PATCH");

// One multipart request (arrival-document api.md): part `payload` holds the JSON text, then one `sj_files` part per file.
// The route requires sj_number and sj_date (BR4); the form in the receive dialog enforces them, so both stay optional here.
// A lost answer is reported as ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const receive = async (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "notes" | "sj_number" | "sj_date">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version" | "received_on">>
    & {
      items: Array<Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch" | "destination_warehouse_slug">
        & Required<Pick<QCIncomingItemInputDTO, "received_qty">>>;
      sj_files?: readonly QCFileSelection[];
    },
  isCurrent?: () => boolean,
): Promise<ResponseQCIncomingDetailDTO> => {
  const { sj_files = [], ...payload } = body;
  const formData = new FormData();
  formData.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
  for (const { file } of sj_files) formData.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, file);
  return parseQCResponse(
    ResponseQCIncomingDetailSchema,
    await apiFetch<unknown>(path(slug, "receive"), {
      method: "POST",
      formData,
      throwOnUnknownOutcome: true,
      ...(isCurrent ? { isCurrent } : {}),
    }),
    INVALID,
  );
};

export const count = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version">>
    & { count_items: QCIncomingCountItemInputDTO[] },
): Promise<ResponseQCIncomingDetailDTO> => post(path(slug, "counts"), body);

export const decide = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { decision_items: QCIncomingDecisionItemInputDTO[] },
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDetailDTO> => apiFetch<unknown>(path(slug, "decisions"), {
  method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true,
}).then(result => parseQCResponse(ResponseQCIncomingDetailSchema, result, INVALID));

// RECEIVE and COUNT corrections need expected_po_version; the API rejects them without it.
export const correct = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "expected_po_version">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "correction_kind" | "source_event_slug" | "reason">>
    & { count_items?: QCIncomingCountItemInputDTO[] },
): Promise<ResponseQCIncomingDetailDTO> => post(path(slug, "corrections"), body);

export const cancel = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key"> & Required<Pick<RequestQCIncomingDTO, "expected_version" | "reason">>,
): Promise<ResponseQCIncomingDetailDTO> => post(path(slug, "cancel"), body);
