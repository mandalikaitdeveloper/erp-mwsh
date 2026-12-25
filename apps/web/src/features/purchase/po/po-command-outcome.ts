import { ApiClientError, ApiOutcomeUnknownError, type IdentityGuard } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";

/**
 * A resend that the access check stopped right before the request left (R37, FS01). Nothing went out: the attempt stays unknown
 * with its first key and body, and the message is the access reason.
 */
export class ResendBlockedError extends Error {
    constructor(reason: string) {
        super(reason);
        this.name = "ResendBlockedError";
    }
}

/**
 * Runs `send` with a guard that also reads the live access right before every request leaves, and so before the automatic resend
 * that follows a token refresh (R37, FS01). `check` returns the access reason, or null. A refusal sends nothing and reaches the
 * outcome layer as `ResendBlockedError`, so the attempt keeps its key and payload. The guard of the outcome layer still decides
 * first (identity, owner).
 */
export async function sendWithLiveAccess<T>(isCurrent: IdentityGuard, check: () => string | null, send: (guard: IdentityGuard) => Promise<T>): Promise<T> {
    const refused: { reason: string | null } = { reason: null };
    const guard: IdentityGuard = Object.assign(() => isCurrent(), {
        beforeSend: () => {
            if (isCurrent.beforeSend && !isCurrent.beforeSend()) return false;
            refused.reason = check();
            return refused.reason === null;
        },
    });
    try {
        return await send(guard);
    } catch (error) {
        if (refused.reason !== null && error instanceof ApiOutcomeUnknownError && error.reason === "identity") throw new ResendBlockedError(refused.reason);
        throw error;
    }
}

/**
 * A resend that the route layer answered with 404 proves nothing about the first request (a proxy or a deploy can answer so).
 * The answer reads as a lost answer, so the attempt stays resendable. A 404 of the PO domain keeps its meaning (`isPoNotFound`).
 */
export function routeNotFoundAsUnknown(error: unknown): unknown {
    if (error instanceof ApiClientError && error.status === 404 && !isPoNotFound(error)) return new ApiOutcomeUnknownError("unreadable", error);
    return error;
}

/**
 * A 404 that the PO domain answered (`NotFoundError`: the PO does not exist). The route layer answers 404 for any path it does not
 * know, with the error name "Not Found" and the code NOT_FOUND too, so the status and the code alone prove nothing.
 */
export function isPoNotFound(error: unknown): boolean {
    if (!(error instanceof ApiClientError) || error.status !== 404) return false;
    const body = error.body;
    return typeof body === "object" && body !== null && "error" in body && body.error === "NotFoundError";
}

export function poOutcomeDescription(reloadError: unknown, error: unknown, noDuplicate = "Data tidak akan tersimpan dua kali."): string {
    if (reloadError instanceof Error) return reloadError.message;
    if (error instanceof ResendBlockedError) return error.message;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    if (error instanceof ApiClientError && ([401, 403, 404].includes(error.status) || classifyMutationOutcome(error) !== "uncertain")) return error.message;
    return `Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. ${noDuplicate}`;
}

export function poFailureMessage(error: unknown): string | null {
    if (error === null || error instanceof ApiClientError) return null;
    if (error instanceof ApiOutcomeUnknownError && error.reason === "identity") return "Sesi berubah. Muat ulang halaman.";
    return "Permintaan PO gagal. Coba lagi.";
}
