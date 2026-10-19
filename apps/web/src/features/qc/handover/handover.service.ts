import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
  QueryQCHandoverSchema,
  ResponseQCHandoverPrintDataSchema,
  ResponseQCHandoverSchema,
  type QCHandoverItemInputDTO,
  type QueryQCHandoverDTO,
  type RequestQCHandoverDTO,
  type ResponseQCHandoverDTO,
  type ResponseQCHandoverPrintDataDTO,
} from "@erp/shared/qc/handover/handover.schema";
import { parseQCResponse, qcPageSchema } from "../incoming/qc-response";

const BASE = "/qc/handover";
const INVALID = "Respons penyerahan RM tidak valid. Coba lagi.";
const PageSchema = qcPageSchema(ResponseQCHandoverSchema, QueryQCHandoverSchema);

const path = (slug: string, action?: string): string => `${BASE}/${encodeURIComponent(slug)}${action ? `/${action}` : ""}`;
const post = async (url: string, body: object, method: "POST" | "PATCH" = "POST"): Promise<ResponseQCHandoverDTO> =>
  parseQCResponse(ResponseQCHandoverSchema, await apiFetch<unknown>(url, { method, json: body }), INVALID);

export const list = async (
  query: Partial<QueryQCHandoverDTO> = {},
): Promise<PaginatedResponse<ResponseQCHandoverDTO, QueryQCHandoverDTO>> =>
  parseQCResponse(PageSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

export const detail = async (slug: string): Promise<ResponseQCHandoverDTO> =>
  parseQCResponse(ResponseQCHandoverSchema, await apiFetch<unknown>(path(slug)), INVALID);

export const printData = async (slug: string): Promise<ResponseQCHandoverPrintDataDTO> =>
  parseQCResponse(ResponseQCHandoverPrintDataSchema, await apiFetch<unknown>(path(slug, "print-data")), INVALID);

// Request bodies follow the field picks of apps/api qc/handover/handover.route.ts.
export const create = (
  body: Pick<RequestQCHandoverDTO, "idempotency_key" | "notes">
    & Required<Pick<RequestQCHandoverDTO, "source_warehouse_slug" | "destination_warehouse_slug" | "occurred_on">>
    & { items: QCHandoverItemInputDTO[] },
): Promise<ResponseQCHandoverDTO> => post(BASE, body);

export const edit = (
  slug: string,
  body: Pick<RequestQCHandoverDTO, "idempotency_key" | "source_warehouse_slug" | "destination_warehouse_slug" | "occurred_on" | "notes" | "items">
    & Required<Pick<RequestQCHandoverDTO, "expected_version">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug), body, "PATCH");

export const submit = (
  slug: string,
  body: Pick<RequestQCHandoverDTO, "idempotency_key"> & Required<Pick<RequestQCHandoverDTO, "expected_version">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug, "submit"), body);

// Approve and reject act on one revision; a newer revision refuses the decision.
type DecideBody = Pick<RequestQCHandoverDTO, "idempotency_key"> & Required<Pick<RequestQCHandoverDTO, "expected_version" | "expected_revision">>;

export const approveQc = (slug: string, body: DecideBody): Promise<ResponseQCHandoverDTO> => post(path(slug, "approve-qc"), body);

export const approveRm = (slug: string, body: DecideBody): Promise<ResponseQCHandoverDTO> => post(path(slug, "approve-rm"), body);

// Rejects the active stage; the API requires the approval key of that stage.
export const reject = (
  slug: string,
  body: DecideBody & Required<Pick<RequestQCHandoverDTO, "reason">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug, "reject"), body);

// surrendered_by_user_slug is the account id of the active user who surrenders the goods.
export const receive = (
  slug: string,
  body: DecideBody & Pick<RequestQCHandoverDTO, "items"> & Required<Pick<RequestQCHandoverDTO, "surrendered_by_user_slug">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug, "receive"), body);

export const cancel = (
  slug: string,
  body: Pick<RequestQCHandoverDTO, "idempotency_key"> & Required<Pick<RequestQCHandoverDTO, "expected_version" | "reason">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug, "cancel"), body);

export const reverse = (
  slug: string,
  body: Pick<RequestQCHandoverDTO, "idempotency_key">
    & Required<Pick<RequestQCHandoverDTO, "expected_version" | "reason" | "physical_return_confirmed">>,
): Promise<ResponseQCHandoverDTO> => post(path(slug, "reverse"), body);
