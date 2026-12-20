import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
  ResponseQCIssueListSchema,
  ResponseQCIssueSchema,
  type QCIssueEventItemInputDTO,
  type QCIssueItemInputDTO,
  type QueryQCIssueDTO,
  type RequestQCIssueDTO,
  type RequestQCIssueReleaseDTO,
  type RequestQCIssueReleaseReverseDTO,
  type ResponseQCIssueDTO,
} from "@erp/shared/qc/issue/issue.schema";
import { parseQCResponse } from "../incoming/qc-response";

const BASE = "/qc/issue";
const INVALID = "Respons Goods Issue QC tidak valid. Coba lagi.";

const path = (slug: string, ...rest: string[]): string =>
  [`${BASE}/${encodeURIComponent(slug)}`, ...rest.map(encodeURIComponent)].join("/");
// With `isCurrent` a lost answer is an ApiOutcomeUnknownError, so the command hook keeps the attempt (FS12).
const post = async (url: string, body: object, isCurrent?: () => boolean): Promise<ResponseQCIssueDTO> =>
  parseQCResponse(ResponseQCIssueSchema, await apiFetch<unknown>(url, { method: "POST", json: body, ...(isCurrent && { isCurrent, throwOnUnknownOutcome: true }) }), INVALID);

export const list = async (
  query: Partial<QueryQCIssueDTO> = {},
): Promise<PaginatedResponse<ResponseQCIssueDTO, QueryQCIssueDTO>> =>
  parseQCResponse(ResponseQCIssueListSchema, await apiFetch<unknown>(BASE, { searchParams: query }), INVALID);

export const detail = async (slug: string): Promise<ResponseQCIssueDTO> =>
  parseQCResponse(ResponseQCIssueSchema, await apiFetch<unknown>(path(slug)), INVALID);

// Request bodies follow the field picks of apps/api qc/issue/issue.route.ts.
export const create = (
  body: Pick<RequestQCIssueDTO, "idempotency_key" | "purpose_detail" | "custodian_location" | "due_date" | "reason" | "notes">
    & Required<Pick<RequestQCIssueDTO, "type" | "purpose" | "occurred_on" | "recipient_name">>
    & { items: QCIssueItemInputDTO[] },
  isCurrent: () => boolean,
): Promise<ResponseQCIssueDTO> => post(BASE, body, isCurrent);

// Loan return of one or more issue items (event_items).
export const recordReturn = (
  slug: string,
  body: Pick<RequestQCIssueDTO, "idempotency_key" | "notes">
    & Required<Pick<RequestQCIssueDTO, "expected_version">>
    & { event_items: QCIssueEventItemInputDTO[] },
  isCurrent: () => boolean,
): Promise<ResponseQCIssueDTO> => post(path(slug, "returns"), body, isCurrent);

// Settles the outstanding loan quantity as consumption (event_items).
export const settle = (
  slug: string,
  body: Pick<RequestQCIssueDTO, "idempotency_key">
    & Required<Pick<RequestQCIssueDTO, "expected_version" | "reason">>
    & { event_items: QCIssueEventItemInputDTO[] },
): Promise<ResponseQCIssueDTO> => post(path(slug, "settlements"), body);

type ReverseBody = Pick<RequestQCIssueDTO, "idempotency_key"> & Required<Pick<RequestQCIssueDTO, "expected_version" | "reason">>;

export const reverse = (slug: string, body: ReverseBody): Promise<ResponseQCIssueDTO> => post(path(slug, "reverse"), body);

export const reverseReturn = (slug: string, eventSlug: string, body: ReverseBody): Promise<ResponseQCIssueDTO> =>
  post(path(slug, "returns", eventSlug, "reverse"), body);

export const reverseSettlement = (slug: string, eventSlug: string, body: ReverseBody): Promise<ResponseQCIssueDTO> =>
  post(path(slug, "settlements", eventSlug, "reverse"), body);

// "Lepas ke Good" of one LOAN issue line, REJECT to GOOD at the QC Warehouse (BR48, api.md → Release).
export const releaseIssue = (slug: string, body: RequestQCIssueReleaseDTO): Promise<ResponseQCIssueDTO> => post(path(slug, "releases"), body);

// Reversal of one release, once and whole (BR48).
export const reverseIssueRelease = (slug: string, eventSlug: string, body: RequestQCIssueReleaseReverseDTO): Promise<ResponseQCIssueDTO> =>
  post(path(slug, "releases", eventSlug, "reverse"), body);
