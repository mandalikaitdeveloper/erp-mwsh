import { ApiClientError } from "@/lib/api";

/**
 * The text of an error toast. Only an `ApiClientError` carries a message that the backend wrote for the
 * user. Any other error (a parse failure, a library message) may name internals, so it gets `fallback`.
 */
export function toastMessage(error: unknown, fallback: string): string {
    return error instanceof ApiClientError ? error.message : fallback;
}
