/**
 * 50 MiB maximum file upload size per contract §10.
 */
export const MAX_REJECT_ATTACHMENT_SIZE_BYTES = 50 * 1024 * 1024;

export const ACCEPTED_ATTACHMENT_INPUT_ACCEPT =
    "application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp";

export const ACCEPTED_ATTACHMENT_MIME_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
] as const;

export const ACCEPTED_ATTACHMENT_EXTENSIONS = [
    ".pdf",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
] as const;

export type FileValidationResult =
    | { valid: true }
    | { valid: false; error: string };

/**
 * Validates download URL scheme. Only https: and http: are allowed.
 * Rejects javascript:, data:, or invalid URLs to prevent XSS.
 */
export function getSafeDownloadUrl(rawUrl: string): URL | null {
    if (!rawUrl || typeof rawUrl !== "string") {
        return null;
    }
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed;
        }
        return null;
    } catch {
        return null;
    }
}

/**
 * Validates reject attachment size and file format before updating state.
 */
export function validateRejectAttachment(file: {
    name: string;
    size: number;
    type: string;
}): FileValidationResult {
    if (file.size > MAX_REJECT_ATTACHMENT_SIZE_BYTES) {
        return {
            valid: false,
            error: "Ukuran file melebihi batas maksimum 50 MB",
        };
    }

    const hasValidMime = (ACCEPTED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type);
    const lowerName = file.name.toLowerCase();
    const hasValidExt = (ACCEPTED_ATTACHMENT_EXTENSIONS as readonly string[]).some((ext) =>
        lowerName.endsWith(ext),
    );

    if (!hasValidMime && !hasValidExt) {
        return {
            valid: false,
            error: "Format file tidak didukung. Gunakan PDF, JPG, PNG, atau WEBP",
        };
    }

    return { valid: true };
}

/**
 * Validates whether a reject document is reversable.
 * Only POSTED RECLASSIFY documents without existing reversal relations can be reversed.
 */
export function isRejectReversable(reject: {
    status?: string | null;
    operation?: string | null;
    reversed_by?: unknown;
    reversal_of?: unknown;
} | null | undefined): boolean {
    if (!reject) return false;
    return Boolean(
        reject.status === "POSTED" &&
        reject.operation === "RECLASSIFY" &&
        !reject.reversed_by &&
        !reject.reversal_of,
    );
}

/**
 * Derives condition balance change labels based on before/after balances and document operation.
 */
export function getConditionBalanceLabels(
    balances: {
        good: { before: number; after: number };
        reject: { before: number; after: number };
    },
    operation?: string | null,
): { goodLabel: string; rejectLabel: string } {
    const isReversal = operation === "REVERSAL";
    const goodDelta = balances.good.after - balances.good.before;
    const rejectDelta = balances.reject.after - balances.reject.before;

    const goodLabel =
        goodDelta > 0 || (isReversal && goodDelta === 0)
            ? "GOOD (Bertambah)"
            : goodDelta < 0
              ? "GOOD (Berkurang)"
              : "GOOD (Tetap)";

    const rejectLabel =
        rejectDelta > 0
            ? "REJECT (Bertambah)"
            : rejectDelta < 0 || (isReversal && rejectDelta === 0)
              ? "REJECT (Berkurang)"
              : "REJECT (Tetap)";

    return { goodLabel, rejectLabel };
}


