import { useCallback, useRef } from "react";

/** Identifies one term document upload: the term, the file, and the request fields (without the key). */
export const termDocumentPayloadId = (termSlug: string, file: File, body: object): string =>
    JSON.stringify([termSlug, file.name, file.size, file.type, file.lastModified, body]);

/**
 * One idempotency key per mounted component (a new open mounts it again), renewed when the payload changes (FS10).
 * A resend of the same payload, after a lost answer or a confirmed failure, keeps the key. An edit gets a new key,
 * so the server never sees one key with two different bodies.
 */
export function usePayloadIdempotencyKey() {
    const keyRef = useRef<string | null>(null);
    const payloadRef = useRef<string | null>(null);
    return useCallback((payloadId: string): string => {
        if (keyRef.current === null || (payloadRef.current !== null && payloadRef.current !== payloadId)) keyRef.current = crypto.randomUUID();
        payloadRef.current = payloadId;
        return keyRef.current;
    }, []);
}
