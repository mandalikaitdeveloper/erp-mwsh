import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import type { z } from "zod";
import { RequestPurchaseOrderDeleteSchema, type RequestPurchaseOrderDeleteDTO } from "@erp/shared/purchase/po/po.schema";

export const DELETE_REASON_REQUIRED = "Alasan penghapusan wajib diisi";

/** The form schema is the field `reason` of the shared request schema: its trim, minimum, maximum, and messages are the only rules. */
export const DeleteDraftFormSchema = RequestPurchaseOrderDeleteSchema.pick({ reason: true });
/** The form keeps the wire field name; the text is always a string. */
export type DeleteDraftFormValues = { reason: string };

/**
 * The maximum that a delete request schema sets for its reason; undefined when it sets none. No local fallback (FF02).
 * The shared reason is a pipe (control text removal, then the string rules): the limit is on the output string of the pipe.
 */
export function reasonMaxLengthOf(request: {
    shape: { reason: z.ZodOptional<z.ZodNullable<z.ZodPipe<z.ZodType<string>, z.ZodString>>> };
}): number | undefined {
    return request.shape.reason.unwrap().unwrap().out.maxLength ?? undefined;
}

/** The limit of the textarea, read from the shared field: the textarea and the validation have one source (FF02). */
export const DELETE_REASON_MAX_LENGTH: number | undefined = reasonMaxLengthOf(RequestPurchaseOrderDeleteSchema);

/**
 * The resolver of the Hapus Draf form (BR17, FF01, FF02). A filled reason is validated by `DeleteDraftFormSchema`. The form
 * adds one rule: a blank reason is allowed, and it is refused when the draft holds a Recommendation line (`isRequired`, read at
 * each submit, so it follows the draft that the dialog shows). UX only: the server validates the same rule (FA01).
 */
export function deleteDraftResolver(isRequired: () => boolean): Resolver<DeleteDraftFormValues> {
    type Result = Awaited<ReturnType<Resolver<DeleteDraftFormValues>>>;
    const filled = zodResolver(DeleteDraftFormSchema);
    return async (values, context, options): Promise<Result> => {
        if ((values.reason ?? "").trim() === "") {
            if (isRequired()) return { values: {}, errors: { reason: { type: "required", message: DELETE_REASON_REQUIRED } } };
            return { values: { reason: "" }, errors: {} };
        }
        const checked = await filled({ reason: values.reason }, context, options as never);
        if (Object.keys(checked.errors).length > 0) return { values: {}, errors: { reason: checked.errors.reason } };
        return { values, errors: {} };
    };
}

/** The wire body: the version of the draft the form read, and the trimmed reason when there is one. */
export function toDeleteDraftRequest(values: DeleteDraftFormValues, expectedVersion: number): RequestPurchaseOrderDeleteDTO {
    const reason = (values.reason ?? "").trim();
    return { expected_version: expectedVersion, ...(reason === "" ? {} : { reason }) };
}
