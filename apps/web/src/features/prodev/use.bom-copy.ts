import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { toastMessage } from "./prodev.errors";
import { memberKey, type ProjectionFormValues } from "./projection-form.schema";
import { useProdevReferenceBomLoader } from "./use.option";

const DIRTY = { shouldDirty: true } as const;

/**
 * Copies the BOM of a member's reference FG into the Projection form. The caller starts a copy from
 * a user action: entering the BOM step or the "Salin ulang" button (BR15, AC18).
 */
export function useBomCopy(form: UseFormReturn<ProjectionFormValues>) {
    const loadReferenceBom = useProdevReferenceBomLoader();
    const [copying, setCopying] = useState<ReadonlySet<string>>(new Set());
    const [copyErrors, setCopyErrors] = useState<Readonly<Record<string, string>>>({});

    const copyReference = async (index: number) => {
        const member = form.getValues(`members.${index}`);
        // Plain strings: `getValues` returns the live form object, which a later edit changes in place.
        const key = memberKey(member);
        const referenceSlug = member.reference_fg_slug;
        const referenceName = member.reference_fg_name;
        setCopying((previous) => new Set(previous).add(key));
        setCopyErrors((previous) => {
            const next = { ...previous };
            delete next[key];
            return next;
        });
        try {
            const reference = await loadReferenceBom(referenceSlug);
            // The user may change the row while the request runs (BR15). A stale response is dropped.
            const current = form.getValues(`members.${index}`);
            if (!current || memberKey(current) !== key || current.reference_fg_slug !== referenceSlug) return;
            form.setValue(
                `members.${index}.bom`,
                reference.items.map((item) => ({
                    rm_slug: item.rm_slug,
                    rm_name: item.rm_name,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc,
                })),
                DIRTY,
            );
            form.setValue(`members.${index}.bom_copied_from`, referenceName, DIRTY);
        } catch (error) {
            const message = toastMessage(error, "BOM referensi gagal dimuat");
            setCopyErrors((previous) => ({ ...previous, [key]: message }));
        } finally {
            setCopying((previous) => {
                const next = new Set(previous);
                next.delete(key);
                return next;
            });
        }
    };

    /**
     * A member that takes part, has a reference FG, and has an empty BOM gets a copy: a new FG and an
     * adopted FG alike (AC32). A member with lines keeps them.
     */
    const copyMissing = () => {
        form.getValues("members").forEach((member, index) => {
            if (member.included && member.reference_fg_slug && member.bom.length === 0) void copyReference(index);
        });
    };

    return { copying, copyErrors, copyReference, copyMissing };
}
