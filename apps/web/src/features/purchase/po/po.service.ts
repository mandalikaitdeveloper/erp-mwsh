import { z } from "zod";
import { ApiClientError, apiFetch } from "@/lib/api";
import { isSafeFileUrl } from "@/lib/file-url";
import { ResponseQCDefectPhotoLinkSchema, type ResponseQCDefectPhotoLinkDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import {
    ResponsePurchaseRejectFollowupDecisionSchema,
    type RequestPurchaseRejectFollowupDTO,
    type ResponsePurchaseRejectFollowupDecisionDTO,
} from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import {
    ResponsePurchaseOrderTermDocumentDownloadSchema,
    ResponsePurchaseOrderTermDocumentSchema,
    type RequestPurchaseOrderTermDocumentDTO,
    type RequestPurchaseOrderTermDocumentDeleteDTO,
    type ResponsePurchaseOrderTermDocumentDTO,
    type ResponsePurchaseOrderTermDocumentDownloadDTO,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderLineSchema,
    ResponsePurchaseOrderSchema,
    type QueryPurchaseOrderDTO,
    type QueryPurchaseOrderLineDTO,
    type RequestPurchaseOrderDeleteDTO,
    type RequestPurchaseOrderCancelDTO,
    type RequestPurchaseOrderFinancialsDTO,
    type RequestPurchaseOrderPaymentCancelDTO,
    type RequestPurchaseOrderPaymentCreateDTO,
    type ResponsePurchaseOrderDTO,
    type ResponsePurchaseOrderLineDTO,
} from "@erp/shared/purchase/po/po.schema";
import {
    ResponsePurchaseOrderBulkSubmitSchema,
    ResponsePurchaseOrderHistorySchema,
    type QueryPurchaseOrderHistoryDTO,
    type RequestPurchaseOrderBulkSubmitDTO,
    type RequestPurchaseOrderDraftCreateDTO,
    type RequestPurchaseOrderDraftReplaceDTO,
    type ResponsePurchaseOrderBulkSubmitDTO,
    type ResponsePurchaseOrderHistoryDTO,
} from "@erp/shared/purchase/po/po-draft.schema";
import type {
    RequestPurchaseOrderApproveDTO,
    RequestPurchaseOrderCorrectionDTO,
    ResponsePurchaseOrderApprovalPreviewDTO,
    ResponsePurchaseOrderApprovalProgressDTO,
    RequestPurchaseOrderSubmitDTO,
} from "@erp/shared/purchase/approval/approval.schema";
import {
    ResponsePurchaseOrderApprovalPreviewSchema,
    ResponsePurchaseOrderApprovalProgressSchema,
} from "@erp/shared/purchase/approval/approval.schema";
import { PURCHASE_SIGNED_DOCUMENT_PART } from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import {
    PurchaseOrderRevisionOutcomeSchema,
    type PurchaseOrderRevisionOutcomeDTO,
} from "@erp/shared/purchase/po/revision/revision.schema";

import {
    RequestPurchaseApprovalPolicySchema,
    ResponsePurchaseApprovalPolicySchema,
    ResponsePurchaseSettingsSchema,
    type RequestPurchaseApprovalPolicyDTO,
    type ResponsePurchaseApprovalPolicyDTO,
    type ResponsePurchaseSettingsDTO,
} from "@erp/shared/purchase/po/settings.schema";
import {
    ResponsePurchaseOrderProdevSourceSchema,
    type ResponsePurchaseOrderProdevSourceDTO,
} from "@erp/shared/purchase/po/po-prodev-source.schema";

import {
    QueryPurchaseOrderItemOptionsSchema,
    ResponsePurchaseOrderItemOptionsSchema,
    type QueryPurchaseOrderItemOptionsDTO,
    type ResponsePurchaseOrderItemOptionsDTO,
} from "@erp/shared/purchase/po/item-options.schema";

const BASE = "/purchase/po";

/**
 * The items a PO line can use for one supplier, with the units and the master price (BR1, BR6, BR12). The line picker
 * calls this; it never reads the RM list. `search` matches the SKU or the name.
 */
export const itemOptions = (
    query: Omit<QueryPurchaseOrderItemOptionsDTO, "take"> & { take?: number },
): Promise<ResponsePurchaseOrderItemOptionsDTO> => {
    const parsed = QueryPurchaseOrderItemOptionsSchema.parse(query);
    return apiFetch<ResponsePurchaseOrderItemOptionsDTO>(`${BASE}/item-options`, {
        searchParams: {
            supplier_slug: parsed.supplier_slug,
            ...(parsed.search ? { search: parsed.search } : {}),
            take: parsed.take,
        },
    }).then((response) => ResponsePurchaseOrderItemOptionsSchema.parse(response));
};

/** The Projections behind the PO lines, for the "Termasuk Prodev" label (BR11). The endpoint accepts up to 100 line slugs; the hook sends at most 50. */
export const prodevSources = (slugs: readonly string[]): Promise<ResponsePurchaseOrderProdevSourceDTO> =>
    apiFetch<ResponsePurchaseOrderProdevSourceDTO>(`${BASE}/prodev-sources`, {
        searchParams: { po_item_slugs: slugs.join(",") },
    }).then((response) => ResponsePurchaseOrderProdevSourceSchema.parse(response));

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryPurchaseOrderDTO): QueryParams => {
    // BR2: the server refuses `scope` together with `tab`, so a tab replaces the scope (an old link maps to a tab in the route).
    const { scope: _scope, ...withoutScope } = query;
    const parsed = QueryPurchaseOrderSchema.parse(query.tab === undefined ? query : withoutScope);
    return {
        search: parsed.search,
        ...(parsed.tab === undefined ? { scope: parsed.scope } : { tab: parsed.tab }),
        ...(parsed.status === undefined ? {} : { status: parsed.status }),
        category: parsed.category,
        supplier_slug: parsed.supplier_slug,
        item_id: parsed.item_id,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
        payment_status: parsed.payment_status,
    };
};

export const list = (
    query: QueryPurchaseOrderDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>>(BASE, {
        searchParams: toParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderSchema.array().parse(response.items),
    }));

const toLineParams = (query: QueryPurchaseOrderLineDTO): QueryParams => {
    const parsed = QueryPurchaseOrderLineSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        category: parsed.category,
        supplier_slug: parsed.supplier_slug,
        item_id: parsed.item_id,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
        payment_status: parsed.payment_status,
    };
};

export const listLines = (
    query: QueryPurchaseOrderLineDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>>(`${BASE}/lines`, {
        searchParams: toLineParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderLineSchema.array().parse(response.items),
    }));

import { QueryPurchaseOrderApprovalSchema, type QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";

const toApprovalParams = (query: QueryPurchaseOrderApprovalDTO): QueryParams => {
    const parsed = QueryPurchaseOrderApprovalSchema.parse(query);
    return {
        search: parsed.search,
        category: parsed.category,
        // PU3: the kind of the inbox row; absent means every kind.
        ...(parsed.kind === undefined ? {} : { kind: parsed.kind }),
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
    };
};

export const listApprovals = (
    query: QueryPurchaseOrderApprovalDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>>(`${BASE}/approvals`, {
        searchParams: toApprovalParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderSchema.array().parse(response.items),
    }));

export const getPurchaseSettings = (): Promise<ResponsePurchaseSettingsDTO> =>
    apiFetch<ResponsePurchaseSettingsDTO>(`${BASE}/settings`)
        .then((response) => ResponsePurchaseSettingsSchema.parse(response));

export const getApprovalPolicy = (): Promise<ResponsePurchaseApprovalPolicyDTO> =>
    apiFetch<ResponsePurchaseApprovalPolicyDTO>(`${BASE}/settings/approval-policy`)
        .then((response) => ResponsePurchaseApprovalPolicySchema.parse(response));

export const updateApprovalPolicy = (body: RequestPurchaseApprovalPolicyDTO): Promise<ResponsePurchaseApprovalPolicyDTO> =>
    apiFetch<ResponsePurchaseApprovalPolicyDTO>(`${BASE}/settings/approval-policy`, {
        method: "PUT",
        json: RequestPurchaseApprovalPolicySchema.parse(body),
    }).then((response) => ResponsePurchaseApprovalPolicySchema.parse(response));

export const detail = (slug: string): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`)
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** The draft create sends lines without quantity or price, and a manual line Priority (BR8, BR19). It has no `change_reason`. */
export const createDraft = (body: RequestPurchaseOrderDraftCreateDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(BASE, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** The draft replace carries `expected_version` and the optional `change_reason` of the history row (BR13). */
export const replaceDraft = (slug: string, body: RequestPurchaseOrderDraftReplaceDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "PUT", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** All change rows of a PO, newest first (BR13). The detail section "Riwayat" reads it. */
export const history = (slug: string, query: QueryPurchaseOrderHistoryDTO): Promise<ResponsePurchaseOrderHistoryDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/history`, { searchParams: { page: query.page, take: query.take } })
        .then((response) => ResponsePurchaseOrderHistorySchema.parse(response));

/**
 * Submits 1 to 100 drafts; one result per draft (BR12). An S11 write: the key makes a resend safe, so a lost answer
 * must reach the dialog (DS-M07).
 */
export const bulkSubmit = (body: RequestPurchaseOrderBulkSubmitDTO, isCurrent?: () => boolean): Promise<ResponsePurchaseOrderBulkSubmitDTO> =>
    apiFetch<unknown>(`${BASE}/bulk-submit`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderBulkSubmitSchema.parse(response));

export const updateDraftFinancials = (
    slug: string,
    body: RequestPurchaseOrderFinancialsDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/financials`, { method: "PATCH", json: body, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** The reason is required by the server for a draft with a Recommendation line (BR17). A lost answer must reach the dialog (DS-M07). */
export const deleteDraft = (
    slug: string,
    body: RequestPurchaseOrderDeleteDTO,
    isCurrent?: () => boolean,
): Promise<{ deleted_slug: string; matched_version: number }> =>
    apiFetch<{ deleted_slug: string; matched_version: number }>(`${BASE}/${encodeURIComponent(slug)}`, { method: "DELETE", json: body, isCurrent, throwOnUnknownOutcome: true });

// nginx rejects oversize bodies with an HTML 413 that apiFetch cannot parse; say what happened instead of a generic error.
const explainTooLarge = (error: unknown): never => {
    if (error instanceof ApiClientError && error.status === 413) {
        throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
    }
    throw error;
};

/** The multipart body of a decision with the signed document (api.md → Approve with document). The text parts are strings; the file part is `document`. */
const decisionForm = (parts: Record<string, string | undefined>, document: File): FormData => {
    const formData = new FormData();
    formData.append(PURCHASE_SIGNED_DOCUMENT_PART.document, document);
    for (const [name, value] of Object.entries(parts)) if (value !== undefined) formData.append(name, value);
    return formData;
};

/**
 * Sends a decision as multipart when a file is set, else as JSON. The key and the file make a resend safe, so a lost answer must
 * reach the dialog (DS-M07).
 */
const sendDecision = (
    path: string,
    text: { expected_version: number; idempotency_key: string; expected_policy_revision?: string },
    document: File | undefined,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(path, {
        method: "POST",
        ...(document === undefined
            ? { json: text }
            : { formData: decisionForm({ ...text, expected_version: String(text.expected_version) }, document) }),
        isCurrent,
        throwOnUnknownOutcome: true,
    }).then((response) => ResponsePurchaseOrderSchema.parse(response)).catch(explainTooLarge);

/** A submit without a file stays JSON (the approval setting is on). With a file it is multipart (the setting is off, BR6). */
export const submitPurchaseOrder = (
    slug: string,
    { document, ...text }: RequestPurchaseOrderSubmitDTO & { document?: File },
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    sendDecision(`${BASE}/${encodeURIComponent(slug)}/submit`, text, document, isCurrent);

/**
 * The approve sends the signed document as multipart; the server refuses an approve without it (BR2, 422). `document` stays
 * optional in the type until the Setujui PO dialog holds the file (T48): without a file the call keeps the old JSON body.
 */
export const approvePurchaseOrder = (
    slug: string,
    { document, ...text }: Pick<RequestPurchaseOrderApproveDTO, "expected_version" | "idempotency_key"> & { document?: File },
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    sendDecision(`${BASE}/${encodeURIComponent(slug)}/approve`, text, document, isCurrent);

/** One step list per PO (BR7): the order of the table of api.md → Approval progress. */
export const getApprovalProgress = (slug: string): Promise<ResponsePurchaseOrderApprovalProgressDTO> =>
    apiFetch<ResponsePurchaseOrderApprovalProgressDTO>(`${BASE}/${encodeURIComponent(slug)}/approval-progress`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderApprovalProgressSchema.parse(response));

/**
 * The PO detail of an amend or a cancel with the revision it wrote (BR19, BR23). `ResponsePurchaseOrderSchema` strips the key,
 * so it is read apart. `null` means the answer holds no revision.
 */
export type ResponsePurchaseOrderRevisionDTO = ResponsePurchaseOrderDTO & { revision_outcome: PurchaseOrderRevisionOutcomeDTO | null };
const RevisionOutcomeEnvelopeSchema = z.object({ revision_outcome: PurchaseOrderRevisionOutcomeSchema.nullish() });
const parseRevisionResponse = (response: unknown): ResponsePurchaseOrderRevisionDTO => ({
    ...ResponsePurchaseOrderSchema.parse(response),
    revision_outcome: RevisionOutcomeEnvelopeSchema.parse(response).revision_outcome ?? null,
});

export const getPurchaseOrderApprovalPreview = (slug: string): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    apiFetch<ResponsePurchaseOrderApprovalPreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/approval-preview`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderApprovalPreviewSchema.parse(response));

export const requestPurchaseOrderCorrection = (slug: string, body: RequestPurchaseOrderCorrectionDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/request-correction`, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const amendPurchaseOrder = (slug: string, body: RequestPurchaseOrderAmendDTO, isCurrent?: () => boolean): Promise<ResponsePurchaseOrderRevisionDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/amend`, { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then(parseRevisionResponse);

/**
 * Cancels the open rest of PO lines. It is a revision that waits for approval (BR23), so the body carries the key of one attempt
 * (DS-M07: a lost answer must be known, and the key makes the resend safe).
 */
export const cancelPurchaseOrder = (
    slug: string,
    body: RequestPurchaseOrderCancelDTO,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderRevisionDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/cancel`, { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then(parseRevisionResponse);

/** Records one payment (S11 write: the outcome layer needs the unknown-outcome error). The server allocates it over the terms. */
export const recordPurchaseOrderPayment = (
    slug: string,
    body: RequestPurchaseOrderPaymentCreateDTO,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/payments`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

/** Cancels one payment (S11 write: the outcome layer needs the unknown-outcome error). The body carries the cancel key. */
export const cancelPurchaseOrderPayment = (
    slug: string,
    paymentSlug: string,
    body: RequestPurchaseOrderPaymentCancelDTO,
    isCurrent?: () => boolean,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/payments/${encodeURIComponent(paymentSlug)}/cancel`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

const termDocumentsPath = (slug: string, termSlug: string): string =>
    `${BASE}/${encodeURIComponent(slug)}/payment-terms/${encodeURIComponent(termSlug)}/documents`;

export const uploadTermDocument = (
    slug: string,
    termSlug: string,
    input: RequestPurchaseOrderTermDocumentDTO & { file: File },
): Promise<ResponsePurchaseOrderTermDocumentDTO> => {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("document_type", input.document_type);
    formData.append("title", input.title);
    formData.append("idempotency_key", input.idempotency_key);
    // BR11: only a supplier invoice carries the invoice fields; the server refuses them for the other types.
    if (input.document_type === "SUPPLIER_INVOICE") {
        if (input.invoice_number !== undefined) formData.append("invoice_number", input.invoice_number);
        if (input.invoice_date !== undefined) formData.append("invoice_date", input.invoice_date);
    }
    return apiFetch<ResponsePurchaseOrderTermDocumentDTO>(termDocumentsPath(slug, termSlug), { method: "POST", formData })
        .then((response) => ResponsePurchaseOrderTermDocumentSchema.parse(response))
        .catch(explainTooLarge);
};

export const deleteTermDocument = (
    slug: string,
    termSlug: string,
    documentSlug: string,
    body: RequestPurchaseOrderTermDocumentDeleteDTO,
): Promise<ResponsePurchaseOrderTermDocumentDTO> =>
    apiFetch<ResponsePurchaseOrderTermDocumentDTO>(`${termDocumentsPath(slug, termSlug)}/${encodeURIComponent(documentSlug)}`, { method: "DELETE", json: body })
        .then((response) => ResponsePurchaseOrderTermDocumentSchema.parse(response));

export const getTermDocumentDownload = (slug: string, termSlug: string, documentSlug: string): Promise<ResponsePurchaseOrderTermDocumentDownloadDTO> =>
    apiFetch<ResponsePurchaseOrderTermDocumentDownloadDTO>(`${termDocumentsPath(slug, termSlug)}/${encodeURIComponent(documentSlug)}/download`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderTermDocumentDownloadSchema.parse(response));

/** The short-lived link of one photo of a baris cacat (lot-inspection AB12). An unsafe address is refused before a component shows it. */
export const rejectFollowupPhotoLink = async (slug: string, photoSlug: string): Promise<ResponseQCDefectPhotoLinkDTO> => {
    const link = ResponseQCDefectPhotoLinkSchema.parse(
        await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/reject-followups/photos/${encodeURIComponent(photoSlug)}`),
    );
    if (!isSafeFileUrl(link.url)) throw new ApiClientError(502, "Tautan foto tidak aman.");
    return link;
};

/** Tindak Lanjut REJECT: Purchasing records "minta pengganti" or "tutup kurang" for one REJECT follow-up (receipt flow BR6). */
export const decideRejectFollowup = (
    slug: string,
    followupSlug: string,
    body: RequestPurchaseRejectFollowupDTO,
): Promise<ResponsePurchaseRejectFollowupDecisionDTO> =>
    apiFetch<ResponsePurchaseRejectFollowupDecisionDTO>(`${BASE}/${encodeURIComponent(slug)}/reject-followups/${encodeURIComponent(followupSlug)}`, {
        method: "POST",
        json: body,
    }).then((response) => ResponsePurchaseRejectFollowupDecisionSchema.parse(response));
