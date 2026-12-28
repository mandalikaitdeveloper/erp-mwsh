import { useCallback, useRef } from "react";

// Each selected File object gets its own number. Metadata (name, size, type, lastModified) can match for two different
// files, and hashing the bytes would block the main thread, so the identity of the object is the file part of the id.
const fileNumbers = new WeakMap<File, number>();
let lastFileNumber = 0;
const fileNumber = (file: File): number => {
    const known = fileNumbers.get(file);
    if (known !== undefined) return known;
    lastFileNumber += 1;
    fileNumbers.set(file, lastFileNumber);
    return lastFileNumber;
};

/** Identifies one term document upload: the term, the selected File object, and the request fields (without the key). */
export const termDocumentPayloadId = (termSlug: string, file: File, body: object): string =>
    JSON.stringify([termSlug, fileNumber(file), body]);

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
