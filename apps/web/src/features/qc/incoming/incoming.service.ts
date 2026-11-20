import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
  QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD,
  QC_INCOMING_CREATE_PAYLOAD_FIELD,
  QC_INCOMING_CREATE_SJ_FILES_FIELD,
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSchema,
  type QCIncomingCountItemInputDTO,
  type QCIncomingDecisionItemInputDTO,
  type QCIncomingItemInputDTO,
  type QueryQCIncomingDTO,
  type RequestQCIncomingCreatePayloadDTO,
  type RequestQCIncomingDTO,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { parseQCResponse } from "./qc-response";

const BASE = "/qc/incoming";
const INVALID = "Respons QC Incoming tidak valid. Coba lagi.";

const path = (slug: string, action?: string): string => `${BASE}/${encodeURIComponent(slug)}${action ? `/${action}` : ""}`;
const post = async (url: string, body: object, method: "POST" | "PATCH" = "POST"): Promise<ResponseQCIncomingDTO> =>
  parseQCResponse(ResponseQCIncomingSchema, await apiFetch<unknown>(url, { method, json: body }), INVALID);

export const list = async (
  query: Partial<QueryQCIncomingDTO> = {},
): Promise<PaginatedResponse<ResponseQCIncomingDTO, QueryQCIncomingDTO>> =>
  parseQCResponse(ResponseQCIncomingListSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

export const detail = async (slug: string): Promise<ResponseQCIncomingDTO> =>
  parseQCResponse(ResponseQCIncomingSchema, await apiFetch<unknown>(path(slug)), INVALID);

// Create is one multipart request (api.md → "Create request (multipart)"): the payload as one JSON text,
// then the files of the two areas. The selection id (N5) only tells two chosen files apart for the
// idempotency key; it never goes on the wire.
type SelectedFile = { id: string; file: File };
export const create = async (input: {
  payload: RequestQCIncomingCreatePayloadDTO;
  sj_files: readonly SelectedFile[];
  packing_list_files: readonly SelectedFile[];
}): Promise<ResponseQCIncomingDTO> => {
  const formData = new FormData();
  formData.append(QC_INCOMING_CREATE_PAYLOAD_FIELD, JSON.stringify(input.payload));
  for (const { file } of input.sj_files) formData.append(QC_INCOMING_CREATE_SJ_FILES_FIELD, file);
  for (const { file } of input.packing_list_files) formData.append(QC_INCOMING_CREATE_PACKING_LIST_FILES_FIELD, file);
  return parseQCResponse(ResponseQCIncomingSchema, await apiFetch<unknown>(BASE, { method: "POST", formData }), INVALID);
};

export const edit = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "sj_number" | "sj_date" | "qc_warehouse_slug" | "notes">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { items?: Array<Required<Pick<QCIncomingItemInputDTO, "po_item_slug" | "sj_qty">>> },
): Promise<ResponseQCIncomingDTO> => post(path(slug), body, "PATCH");

export const receive = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "notes">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version" | "received_on">>
    & {
      items: Array<Pick<QCIncomingItemInputDTO, "po_item_slug" | "over_receipt_reason" | "supplier_batch">
        & Required<Pick<QCIncomingItemInputDTO, "received_qty">>>;
    },
): Promise<ResponseQCIncomingDTO> => post(path(slug, "receive"), body);

export const count = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version">>
    & { count_items: QCIncomingCountItemInputDTO[] },
): Promise<ResponseQCIncomingDTO> => post(path(slug, "counts"), body);

export const decide = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { decision_items: QCIncomingDecisionItemInputDTO[] },
): Promise<ResponseQCIncomingDTO> => post(path(slug, "decisions"), body);

// RECEIVE and COUNT corrections need expected_po_version; the API rejects them without it.
export const correct = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "expected_po_version">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "correction_kind" | "source_event_slug" | "reason">>,
): Promise<ResponseQCIncomingDTO> => post(path(slug, "corrections"), body);

export const cancel = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key"> & Required<Pick<RequestQCIncomingDTO, "expected_version" | "reason">>,
): Promise<ResponseQCIncomingDTO> => post(path(slug, "cancel"), body);
