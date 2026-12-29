import { ApiClientError, apiFetch } from "@/lib/api";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    ResponsePurchaseOrderRevisionDetailSchema,
    ResponsePurchaseOrderRevisionListSchema,
    type RequestPurchaseOrderRevisionApproveFormDTO,
    type RequestPurchaseOrderRevisionReturnDTO,
    type RequestPurchaseOrderRevisionWithdrawDTO,
    type ResponsePurchaseOrderRevisionDetailDTO,
    type ResponsePurchaseOrderRevisionListDTO,
} from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_SIGNED_DOCUMENT_PART } from "@erp/shared/purchase/po/signed-document/signed-document.schema";

const BASE = "/purchase/po";
const revisionPath = (slug: string, revisionSlug: string): string =>
    `${BASE}/${encodeURIComponent(slug)}/revisions/${encodeURIComponent(revisionSlug)}`;

/** Revisions of one PO, newest first (api.md → Revision read). At most 100 rows, no paging. */
export const listRevisions = (slug: string): Promise<ResponsePurchaseOrderRevisionListDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/revisions`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderRevisionListSchema.parse(response));

/** One revision with the compare rows, the proposed state, and the split (api.md → Revision read). */
export const getRevision = (slug: string, revisionSlug: string): Promise<ResponsePurchaseOrderRevisionDetailDTO> =>
    apiFetch<unknown>(revisionPath(slug, revisionSlug), { method: "GET" })
        .then((response) => ResponsePurchaseOrderRevisionDetailSchema.parse(response));

// nginx rejects an oversize body with an HTML 413 that apiFetch cannot parse; say what happened instead of a generic error.
const explainTooLarge = (error: unknown): never => {
    if (error instanceof ApiClientError && error.status === 413) {
        throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
    }
    throw error;
};

/**
 * The multipart body of the approve (api.md → Revision approve and return): `document` for an amend or a split (PO A),
 * `document_b` only for a split (PO B), and the key. A cancel of the open quantity sends the key alone. The approve has no
 * `expected_version`: the PO runs on during the wait (BR21).
 */
const approveForm = ({ document, document_b, idempotency_key }: RequestPurchaseOrderRevisionApproveFormDTO & { document?: File; document_b?: File }): FormData => {
    const formData = new FormData();
    if (document !== undefined) formData.append(PURCHASE_SIGNED_DOCUMENT_PART.document, document);
    if (document_b !== undefined) formData.append(PURCHASE_SIGNED_DOCUMENT_PART.document_b, document_b);
    formData.append("idempotency_key", idempotency_key);
    return formData;
};

/** Approves a pending revision. The key and the files make a resend safe, so a lost answer must reach the dialog (DS-M07). */
export const approveRevision = (
    slug: string,
    revisionSlug: string,
    body: RequestPurchaseOrderRevisionApproveFormDTO & { document?: File; document_b?: File },
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<unknown>(`${revisionPath(slug, revisionSlug)}/approve`, { method: "POST", formData: approveForm(body), isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response))
        .catch(explainTooLarge);

/** Returns a pending revision with a reason (BR21). The PO stays unchanged. */
export const returnRevision = (
    slug: string,
    revisionSlug: string,
    body: RequestPurchaseOrderRevisionReturnDTO,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<unknown>(`${revisionPath(slug, revisionSlug)}/return`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** Withdraws a pending revision, split, or cancel with a reason (BR29). The PO stays unchanged. */
export const withdrawRevision = (
    slug: string,
    revisionSlug: string,
    body: RequestPurchaseOrderRevisionWithdrawDTO,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<unknown>(`${revisionPath(slug, revisionSlug)}/withdraw`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));
