import { z } from "zod";
import {
    RequestSplitFieldsSchema,
    type RequestSplitDTO,
    type RequestSplitPreviewDTO,
} from "@erp/shared/purchase/po/split/split.schema";

/**
 * The Pisah Priority form (L397): the shared base without the fields that the user does not edit. The kind is fixed, and the server
 * finds the parts (PU2 BR13). `reason` is text in the form and `null` on the wire.
 */
export const SplitFormSchema = RequestSplitFieldsSchema.omit({ kind: true, parts: true, keep: true, idempotency_key: true, reason: true }).extend({
    reason: z.string().max(500, "Alasan maksimal 500 karakter"),
});
export type SplitFormValues = z.input<typeof SplitFormSchema>;

/** The input of the preview. The reason is not part of it. */
export function toSplitPreviewRequest(form: SplitFormValues): RequestSplitPreviewDTO {
    return { expected_version: form.expected_version, kind: "PRIORITY" };
}

/** The request body without the key (the outcome layer adds it). */
export function toSplitRequest(form: SplitFormValues): Omit<RequestSplitDTO, "idempotency_key"> {
    return { expected_version: form.expected_version, kind: "PRIORITY", reason: form.reason.trim() === "" ? null : form.reason.trim() };
}
