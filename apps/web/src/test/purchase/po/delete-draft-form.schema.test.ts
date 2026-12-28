// P2-R2-F8, P2-R3-F7 (FF01, FF02): the form schema is the field `reason` of the shared delete request schema, and the textarea limit
// has the same source. The form adds only the rule of a blank reason and of a required reason.
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { RequestPurchaseOrderDeleteSchema } from "@erp/shared/purchase/po/po.schema";
import {
    DELETE_REASON_MAX_LENGTH,
    DELETE_REASON_REQUIRED,
    DeleteDraftFormSchema,
    deleteDraftResolver,
    reasonMaxLengthOf,
    toDeleteDraftRequest,
} from "@/features/purchase/po/delete-draft-form.schema";

const shared = RequestPurchaseOrderDeleteSchema.shape.reason;
const sharedMessage = (reason: string): string | undefined => {
    const parsed = shared.safeParse(reason);
    return parsed.success ? undefined : parsed.error.issues[0]?.message;
};
const formMessage = async (reason: string, required: boolean): Promise<string | undefined> => {
    const result = await deleteDraftResolver(() => required)({ reason }, undefined, { fields: {}, shouldUseNativeValidation: false } as never);
    return result.errors.reason?.message;
};

describe("the form schema has one source: the shared delete request (P2-R3-F7)", () => {
    test("the form schema is a pick of the shared request schema, not a new object", () => {
        expect(Object.keys(DeleteDraftFormSchema.shape)).toEqual(["reason"]);
        expect(DeleteDraftFormSchema.shape.reason).toBe(shared);
    });

    test("the limit of the textarea is the maximum of the shared field", () => {
        expect(DELETE_REASON_MAX_LENGTH).toBe(shared.unwrap().unwrap().out.maxLength ?? undefined);
    });

    // R5-F4: the reader of the limit has no local fallback; it follows the field it is given.
    test("a field with a maximum gives that maximum, and a field without one gives undefined", () => {
        const field = (reason: z.ZodString) => ({ shape: { reason: z.string().pipe(reason).nullable().optional() } });
        expect(reasonMaxLengthOf(field(z.string().max(120)))).toBe(120);
        expect(reasonMaxLengthOf(field(z.string()))).toBeUndefined();
    });

    // Contract-agnostic: the long text comes from the limit that the contract sets (or a very long text when it sets none),
    // and the form must agree with the shared field in both cases.
    test("a filled reason fails with the very message of the shared field", async () => {
        const tooLong = "x".repeat((DELETE_REASON_MAX_LENGTH ?? 5000) + 1);
        expect(await formMessage(tooLong, false)).toBe(sharedMessage(tooLong));
        expect(await formMessage(tooLong, true)).toBe(sharedMessage(tooLong));
        if (DELETE_REASON_MAX_LENGTH !== undefined) expect(sharedMessage(tooLong)).toBeDefined();
    });

    test("a filled reason passes exactly when the shared field accepts it", async () => {
        for (const reason of ["Salah supplier", "  Salah supplier  ", "x".repeat(500), ` ${"x".repeat(500)} `]) {
            expect(await formMessage(reason, true), JSON.stringify(reason)).toBe(sharedMessage(reason));
        }
    });

    test("a blank reason: optional passes, required says 'Alasan penghapusan wajib diisi'", async () => {
        for (const reason of ["", "   "]) {
            expect(await formMessage(reason, false)).toBeUndefined();
            expect(await formMessage(reason, true)).toBe(DELETE_REASON_REQUIRED);
        }
        expect(DELETE_REASON_REQUIRED).toBe("Alasan penghapusan wajib diisi");
    });

    test("toDeleteDraftRequest sends the version alone for a blank reason, and the trimmed reason otherwise", () => {
        expect(toDeleteDraftRequest({ reason: "  " }, 3)).toEqual({ expected_version: 3 });
        expect(toDeleteDraftRequest({ reason: " Salah " }, 3)).toEqual({ expected_version: 3, reason: "Salah" });
    });
});
