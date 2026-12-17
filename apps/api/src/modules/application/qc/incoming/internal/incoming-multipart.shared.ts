import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { QC_ARRIVAL_MAX_TOTAL_BYTES } from "@erp/shared/qc/incoming/incoming.schema";
import { PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";

// The multipart writes with files: arrival (Tandai Tiba), receive (Terima Fisik), and the photos of a quality decision.
// validate() supports json, query, and param only, so these routes parse the parts here with the shared schema.

type MultipartContext = Context<{ Variables: { user: RequestUser } }>;
export type MultipartPart = string | File | Array<string | File>;
export type MultipartParts = Record<string, MultipartPart>;

// The multipart overhead allowed on top of the file total (S06).
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

// A valid payload is short JSON. The cap stops a huge text part before JSON.parse builds an object graph (S22).
// The cap counts UTF-8 bytes, as api.md states: a character above U+007F takes more than one byte (BE-SEC-03).
const PAYLOAD_MAX_BYTES = 16 * 1024;

export const refuse = (message: string, path: Array<string | number>, statusCode = 400) =>
    new ValidationError(message, [{ path, message }], statusCode);

/** One or many parts of a field as files; a text value in a file part is refused (the service never sees it). */
export function filesOf(value: MultipartPart | undefined, field: string): File[] {
    const parts = value === undefined ? [] : Array.isArray(value) ? value : [value];
    return parts.map((part, index) => {
        if (!(part instanceof File)) throw refuse("Bagian ini harus berupa file", [field, index]);
        return part;
    });
}

/** The file total of a request plus the multipart overhead, checked before the body is parsed (S06, S22). */
export const multipartFilesBodyLimit = () => bodyLimit({
    maxSize: QC_ARRIVAL_MAX_TOTAL_BYTES + MULTIPART_OVERHEAD_BYTES,
    onError: () => { throw new PayloadTooLargeError("Total ukuran file maksimal 100 MB", "DOCUMENT_FILE_TOO_LARGE"); },
});

export type MultipartPayloadOptions<T> = {
    /** The part that holds the JSON text. */
    payloadField: string;
    /** Every other part the route accepts. A part with another name answers 422. */
    knownParts: readonly string[];
    schema: z.ZodType<T>;
    /** The message of a schema failure (422) with the field paths of the JSON route. */
    invalidMessage: string;
    /** The byte cap of the payload text; the default is the 16 KiB of the arrival and receive routes. */
    payloadMaxBytes?: number;
};

/** Reads the JSON `payload` part, validates it with the shared schema, and returns the other parts for the file checks. */
export async function readMultipartPayload<T>(
    c: MultipartContext,
    options: MultipartPayloadOptions<T>,
): Promise<{ payload: T; parts: MultipartParts }> {
    if (!c.req.header("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
        throw refuse("Permintaan harus multipart/form-data dengan bagian payload", [options.payloadField]);
    }
    // A broken multipart body (for example a missing boundary) makes parseBody throw; that is a client error, not a 500.
    const parts: MultipartParts = await c.req.parseBody({ all: true }).catch(() => {
        throw refuse("Badan multipart tidak valid", [options.payloadField]);
    });
    const unknownPart = Object.keys(parts).find((key) => key !== options.payloadField && !options.knownParts.includes(key));
    if (unknownPart !== undefined) throw refuse("Bagian tidak dikenal", [unknownPart], 422);
    const payloadText = parts[options.payloadField];
    if (typeof payloadText !== "string") throw refuse("Bagian payload wajib berisi teks JSON", [options.payloadField]);
    const payloadMaxBytes = options.payloadMaxBytes ?? PAYLOAD_MAX_BYTES;
    if (Buffer.byteLength(payloadText, "utf8") > payloadMaxBytes) {
        throw refuse(`Bagian payload terlalu besar (maksimal ${payloadMaxBytes / 1024} KiB)`, [options.payloadField], 422);
    }
    let raw: unknown;
    try {
        raw = JSON.parse(payloadText);
    } catch {
        throw refuse("Bagian payload bukan JSON yang valid", [options.payloadField]);
    }
    // The field paths stay as the JSON route answered them, so the form maps each error onto its field.
    const parsed = options.schema.safeParse(raw);
    if (!parsed.success) {
        throw new ValidationError(options.invalidMessage, parsed.error.issues.map((issue) => ({ path: issue.path, message: issue.message })), 422);
    }
    return { payload: parsed.data, parts };
}

// S06 (QA Q6): the largest body of these writes is smaller than a decision body (incoming.decision.route.ts), so the
// 2 MiB limit keeps a margin. A larger body is refused with 413 before it is parsed.
const INCOMING_MAX_BODY_BYTES = 2 * 1024 * 1024;
export const incomingBodyLimit = bodyLimit({
    maxSize: INCOMING_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 2 MB"); },
});
