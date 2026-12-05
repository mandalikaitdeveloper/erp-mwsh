import { apiFetch, ApiClientError } from "@/lib/api";

/** POST one attachment to `<document path>/attachments` and parse the answer with the schema of the feature. */
export async function uploadItemStockAttachment<T>(documentPath: string, data: { file: File; title: string; idempotency_key: string }, schema: { parse: (raw: unknown) => T }, isCurrent?: () => boolean): Promise<T> {
    const formData = new FormData();
    formData.append("file", data.file);
    formData.append("title", data.title);
    formData.append("idempotency_key", data.idempotency_key);
    try {
        return schema.parse(await apiFetch<unknown>(`${documentPath}/attachments`, { method: "POST", formData, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
    } catch (error) {
        if (error instanceof ApiClientError && error.status === 413) {
            throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
        }
        throw error;
    }
}
