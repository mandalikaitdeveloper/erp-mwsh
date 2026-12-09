import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
  ResponseQCIncomingListSchema,
  ResponseQCIncomingSamplingPlansSchema,
  ResponseQCIncomingSchema,
  type QCIncomingCountItemInputDTO,
  type QCIncomingDecisionItemInputDTO,
  type QCIncomingItemInputDTO,
  type QueryQCIncomingDTO,
  type RequestQCIncomingDTO,
  type ResponseQCIncomingDTO,
  type ResponseQCIncomingSamplingPlansDTO,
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

export const detail = async (slug: string, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  parseQCResponse(ResponseQCIncomingSchema, await apiFetch<unknown>(path(slug), { isCurrent }), INVALID);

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
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDTO> => apiFetch<unknown>(path(slug, "decisions"), {
  method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true,
}).then(result => parseQCResponse(ResponseQCIncomingSchema, result, INVALID));

// RECEIVE and COUNT corrections need expected_po_version; the API rejects them without it.
export const correct = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "expected_po_version">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "correction_kind" | "source_event_slug" | "reason">>
    & { count_items?: QCIncomingCountItemInputDTO[] },
): Promise<ResponseQCIncomingDTO> => post(path(slug, "corrections"), body);

export const cancel = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key"> & Required<Pick<RequestQCIncomingDTO, "expected_version" | "reason">>,
): Promise<ResponseQCIncomingDTO> => post(path(slug, "cancel"), body);
