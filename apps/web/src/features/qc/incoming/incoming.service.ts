import { apiFetch } from "@/lib/api";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import {
  ResponsePurchaseTrackingDestinationWarehouseListSchema,
  type ResponsePurchaseTrackingDestinationWarehouseListDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import {
  QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
  QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD,
  QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
  ResponseQCIncomingListSchema,
  ResponseQCInternalBatchSuggestionSchema,
  type QCIncomingItemInputDTO,
  type QueryQCIncomingDTO,
  type RequestQCIncomingDTO,
  type RequestQCIncomingSupplierBatchDTO,
  type ResponseQCIncomingDTO,
  type ResponseQCIncomingListDTO,
  type ResponseQCInternalBatchSuggestionDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { RequestQCIncomingFullInspectionDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { INCOMING_BASE, INCOMING_INVALID, incomingPath, parseIncoming } from "./incoming-request";
import { parseQCResponse } from "./qc-response";

// The count and the decision have their own services: incoming-count.service.ts and incoming-decision.service.ts.
const post = async (url: string, body: object, method: "POST" | "PATCH" = "POST"): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(url, { method, json: body }));

// The list row adds the ordered item names (qc/incoming-item api.md, N2); detail and mutations keep ResponseQCIncomingDTO.
export const list = async (
  query: Partial<QueryQCIncomingDTO> = {},
): Promise<ResponseQCIncomingListDTO> =>
  parseQCResponse(ResponseQCIncomingListSchema, await apiFetch<unknown>(INCOMING_BASE, { searchParams: query }), INCOMING_INVALID);

// Destination choices of Terima Fisik (BR14). Needs qc:incoming:receive only (FS01-B1); the same list as the Tandai Tiba lookup.
export const destinationWarehouses = async (): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> =>
  parseQCResponse(ResponsePurchaseTrackingDestinationWarehouseListSchema, await apiFetch<unknown>(`${INCOMING_BASE}/destination-warehouses`), INCOMING_INVALID);

export const detail = async (slug: string, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(incomingPath(slug), { isCurrent }));

// Request bodies follow the field picks of apps/api qc/incoming/incoming.route.ts.
export const edit = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "delivery_note_number" | "delivery_note_date" | "qc_warehouse_slug" | "notes">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { items?: Array<Required<Pick<QCIncomingItemInputDTO, "po_item_slug" | "delivery_note_qty">>> },
): Promise<ResponseQCIncomingDTO> => post(incomingPath(slug), body, "PATCH");

// One multipart request (arrival-document api.md): part `payload` holds the JSON text, then one `sj_files` or
// `packing_list_files` part per file.
// The SJ number and the SJ date are optional (final-decision BR24). The server keeps the stored values without them.
// `delivery_note_number_absent` ("Tidak ada nomor SJ") goes without both: the server takes the internal number and the date (BR63–BR65).
// A lost answer is reported as ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const receive = async (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "notes" | "delivery_note_number" | "delivery_note_date" | "delivery_note_number_absent" | "internal_batch_number">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version" | "received_on">>
    & {
      items: Array<Pick<QCIncomingItemInputDTO,
        "po_item_slug" | "over_receipt_reason" | "supplier_batch" | "supplier_batch_absent" | "destination_warehouse_slug" | "packing_lines" | "confirm_over_tolerance">
        & Required<Pick<QCIncomingItemInputDTO, "received_qty">>>;
      sj_files?: readonly QCFileSelection[];
      packing_list_files?: readonly QCFileSelection[];
    },
  isCurrent?: () => boolean,
): Promise<ResponseQCIncomingDTO> => {
  const { sj_files = [], packing_list_files = [], ...payload } = body;
  const formData = new FormData();
  formData.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
  for (const { file } of sj_files) formData.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, file);
  for (const { file } of packing_list_files) formData.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, file);
  return parseIncoming(await apiFetch<unknown>(incomingPath(slug, "receive"), {
    method: "POST",
    formData,
    throwOnUnknownOutcome: true,
    ...(isCurrent ? { isCurrent } : {}),
  }));
};

// "Ubah Terima Fisik": the supplier batch of open lots (final-decision api.md → Supplier batch request, BR41–BR47), the real SJ
// number of an internal one (`sj`, BR68), or both in one request.
// A lost answer is reported as ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const updateSupplierBatches = async (
  slug: string,
  body: Omit<RequestQCIncomingSupplierBatchDTO, "idempotency_key">,
  idempotency_key: string,
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(incomingPath(slug, "supplier-batches"), {
    method: "PATCH", json: { idempotency_key, ...body }, isCurrent, throwOnUnknownOutcome: true,
  }));

// Kepala QC moves an open HOLD to "Sortir 100%" or "Hitung 100%" (full-inspection BR13). A lost answer is reported as
// ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const orderFullInspection = async (
  slug: string,
  body: Omit<RequestQCIncomingFullInspectionDTO, "idempotency_key">,
  idempotency_key: string,
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(incomingPath(slug, "full-inspections"), {
    method: "POST", json: { idempotency_key, ...body }, isCurrent, throwOnUnknownOutcome: true,
  }));

// The suggestion of "Nomor internal" (final-decision api.md → Suggestion read, BR58). Before the receipt the date of the form
// names the month; after it (`received_on` undefined) the server takes the stored date. The read reserves nothing.
export const internalBatchSuggestion = async (
  slug: string,
  received_on: string | undefined,
  isCurrent: () => boolean,
): Promise<ResponseQCInternalBatchSuggestionDTO> =>
  parseQCResponse(
    ResponseQCInternalBatchSuggestionSchema,
    await apiFetch<unknown>(incomingPath(slug, "internal-batch-suggestion"), received_on === undefined ? { isCurrent } : { searchParams: { received_on }, isCurrent }),
    INCOMING_INVALID,
  );

// A RECEIVE correction needs expected_po_version; the API rejects it without it. Koreksi Hitung: incoming-count.service.ts.
export const correct = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key" | "expected_po_version">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "source_event_slug" | "reason">>
    & { correction_kind: Exclude<QCIncomingCorrectionKindDTO, "COUNT"> },
): Promise<ResponseQCIncomingDTO> => post(incomingPath(slug, "corrections"), body);

export const cancel = (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key"> & Required<Pick<RequestQCIncomingDTO, "expected_version" | "reason">>,
): Promise<ResponseQCIncomingDTO> => post(incomingPath(slug, "cancel"), body);
