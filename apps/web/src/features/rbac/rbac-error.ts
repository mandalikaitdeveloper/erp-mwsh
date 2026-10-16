import { ApiClientError } from "@/lib/api";

/** 409 code from `PUT /rbac/positions/order` when the Position set changed after the list loaded. */
export const POSITION_ORDER_STALE = "POSITION_ORDER_STALE";

/** Read the `code` field of an API error body (`{ success: false, code, message }`). */
export function apiErrorCode(error: unknown): string | undefined {
    if (!(error instanceof ApiClientError)) return undefined;
    const body = error.body;
    if (typeof body !== "object" || body === null || !("code" in body)) return undefined;
    return typeof body.code === "string" ? body.code : undefined;
}
