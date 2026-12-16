import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { toastMessage } from "./prodev.errors";
import { memberKey, recipeLinesToFormLines, type ProjectionFormValues } from "./projection-form.schema";
import { useProdevReferenceRecipeLoader } from "./use.option";

const DIRTY = { shouldDirty: true } as const;

/**
 * Copies the recipe of a member's reference FG item into the Projection form. The caller starts a copy from
 * a user action: entering the BOM step or the "Salin ulang" button (BR7, AC10).
 */
export function useBomCopy(form: UseFormReturn<ProjectionFormValues>) {
    const loadReferenceRecipe = useProdevReferenceRecipeLoader();
    const [copying, setCopying] = useState<ReadonlySet<string>>(new Set());
    const [copyErrors, setCopyErrors] = useState<Readonly<Record<string, string>>>({});

    const copyReference = async (index: number) => {
        const member = form.getValues(`members.${index}`);
        // Plain strings: `getValues` returns the live form object, which a later edit changes in place.
        const key = memberKey(member);
        const referenceItemId = member.reference_item_id;
        const referenceName = member.reference_name;
        setCopying((previous) => new Set(previous).add(key));
        setCopyErrors((previous) => {
            const next = { ...previous };
            delete next[key];
            return next;
        });
        try {
            const reference = await loadReferenceRecipe(referenceItemId);
            // The user may change the row while the request runs (BR7). A stale response is dropped.
            const current = form.getValues(`members.${index}`);
            if (!current || memberKey(current) !== key || current.reference_item_id !== referenceItemId) return;
            form.setValue(`members.${index}.bom`, recipeLinesToFormLines(reference.items), DIRTY);
            form.setValue(`members.${index}.bom_copied_from`, referenceName, DIRTY);
        } catch (error) {
            const message = toastMessage(error, "Resep referensi gagal dimuat");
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
     * A member that takes part, has a reference FG item, and has an empty BOM gets a copy: a new FG item and an
     * adopted FG item alike. A member with lines keeps them.
     */
    const copyMissing = () => {
        form.getValues("members").forEach((member, index) => {
            if (member.included && member.reference_item_id && member.bom.length === 0) void copyReference(index);
        });
    };

    return { copying, copyErrors, copyReference, copyMissing };
}
