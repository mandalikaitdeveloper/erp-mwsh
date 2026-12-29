import { ApiClientError } from "@/lib/api";

/**
 * nginx rejects an oversize body with an HTML 413 that apiFetch cannot parse; say what happened instead of a generic error.
 * Shared by every PO upload service (the approve with the document, the revision approve, the term document).
 */
export const explainTooLarge = (error: unknown): never => {
    if (error instanceof ApiClientError && error.status === 413) {
        throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
    }
    throw error;
};
