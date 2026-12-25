// P2-R2-F8 (FF01, FF02): the form validates a filled reason with the field of the shared delete contract. The form adds only
// the rules of an empty reason and of a required reason.
import { describe, expect, test } from "vitest";
import { RequestPurchaseOrderDeleteSchema } from "@erp/shared/purchase/po/po.schema";
import { DELETE_REASON_REQUIRED, createDeleteDraftFormSchema, toDeleteDraftRequest } from "@/features/purchase/po/delete-draft-form.schema";

const shared = RequestPurchaseOrderDeleteSchema.shape.reason;
const sharedMessage = (reason: string): string | undefined => {
    const parsed = shared.safeParse(reason);
    return parsed.success ? undefined : parsed.error.issues[0]?.message;
};
const formMessage = (reason: string, required: boolean): string | undefined => {
    const parsed = createDeleteDraftFormSchema(required).safeParse({ reason });
    return parsed.success ? undefined : parsed.error.issues[0]?.message;
};

describe("createDeleteDraftFormSchema", () => {
    test("a filled reason fails with the very message of the shared field (the limit lives in the contract)", () => {
        const tooLong = "x".repeat(501);
        expect(sharedMessage(tooLong)).toBeDefined();
        expect(formMessage(tooLong, false)).toBe(sharedMessage(tooLong));
        expect(formMessage(tooLong, true)).toBe(sharedMessage(tooLong));
    });

    test("a filled reason passes exactly when the shared field accepts it", () => {
        for (const reason of ["Salah supplier", "  Salah supplier  ", "x".repeat(500), ` ${"x".repeat(500)} `]) {
            expect(formMessage(reason, true), JSON.stringify(reason)).toBe(sharedMessage(reason));
        }
    });

    test("an empty or blank reason: optional passes, required says 'Alasan penghapusan wajib diisi'", () => {
        for (const reason of ["", "   "]) {
            expect(formMessage(reason, false)).toBeUndefined();
            expect(formMessage(reason, true)).toBe(DELETE_REASON_REQUIRED);
        }
        expect(DELETE_REASON_REQUIRED).toBe("Alasan penghapusan wajib diisi");
    });

    test("toDeleteDraftRequest sends the version alone for an empty reason, and the trimmed reason otherwise", () => {
        expect(toDeleteDraftRequest({ reason: "  " }, 3)).toEqual({ expected_version: 3 });
        expect(toDeleteDraftRequest({ reason: " Salah " }, 3)).toEqual({ expected_version: 3, reason: "Salah" });
    });
});
