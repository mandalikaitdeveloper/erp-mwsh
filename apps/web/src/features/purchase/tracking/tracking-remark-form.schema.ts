import { z } from "zod";
import {
    RequestPurchaseTrackingRemarkSchema,
    type RequestPurchaseTrackingRemarkDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

// The wire rules of `@erp/shared` stay the authority; the form reuses their field schemas. The correction note is
// optional on the wire and required by the form only on a completed PO (BR22, tracking BR20).
const wire = RequestPurchaseTrackingRemarkSchema.shape;
const NOTE_REQUIRED_MESSAGE = "Catatan koreksi wajib diisi";

export type RemarkFormValues = { remark: string; note: string };

export const remarkFormSchema = ({ requireNote }: { requireNote: boolean }) =>
    z.object({
        remark: wire.remark,
        note: z.string().superRefine((value, ctx) => {
            if (value.trim() === "") {
                if (requireNote) ctx.addIssue({ code: "custom", message: NOTE_REQUIRED_MESSAGE });
                return;
            }
            const parsed = wire.note.safeParse(value);
            if (parsed.success) return;
            for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
        }),
    });

export const remarkFormDefaults = (text: string | null): RemarkFormValues => ({ remark: text ?? "", note: "" });

/** Version 0 marks a PO that has no remark row yet. The idempotency key is added by the mutation hook. */
export function remarkFormToRequest(values: RemarkFormValues, savedVersion: number | null): Omit<RequestPurchaseTrackingRemarkDTO, "idempotency_key"> {
    const note = values.note.trim();
    return { expected_version: savedVersion ?? 0, remark: values.remark.trim(), ...(note === "" ? {} : { note }) };
}

/** The form field of a 422 detail path; null when the path has no control. */
export function remarkFieldForApiPath(path: string | Array<string | number>): "remark" | "note" | null {
    const head = Array.isArray(path) ? path[0] : path.split(".")[0];
    return head === "remark" || head === "note" ? head : null;
}
