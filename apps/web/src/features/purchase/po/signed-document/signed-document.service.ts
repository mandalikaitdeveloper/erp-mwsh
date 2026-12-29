import {
    ResponsePurchaseOrderSignedDocumentDownloadSchema,
    ResponsePurchaseOrderSignedDocumentListSchema,
    type ResponsePurchaseOrderSignedDocumentDownloadDTO,
    type ResponsePurchaseOrderSignedDocumentListDTO,
} from "@erp/shared/purchase/po/signed-document/signed-document.schema";
import { apiFetch } from "@/lib/api";

// The reads of the signed PO document (transaction-control api.md → Endpoints). The write is the multipart approve in `po.service.ts`.
// The steps of the approval progress are read by `po.service.ts` → `getApprovalProgress` (the basis).
const BASE = "/purchase/po";

/** Every signed document of the PO, newest first (BR4). */
export const list = (slug: string): Promise<ResponsePurchaseOrderSignedDocumentListDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/signed-documents`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderSignedDocumentListSchema.parse(response));

/** A presigned URL of one document (`inline`). It expires, so the caller reads it in the click. */
export const download = (slug: string, documentSlug: string): Promise<ResponsePurchaseOrderSignedDocumentDownloadDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/signed-documents/${encodeURIComponent(documentSlug)}/download`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderSignedDocumentDownloadSchema.parse(response));
