import { useCallback, useRef } from "react";
import type { FieldArrayWithId, UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

export function useSupplierItemSubmitGuard(
    form: UseFormReturn<PurchaseOrderFormValues>,
    fields: FieldArrayWithId<PurchaseOrderFormValues, "items", "id">[],
) {
    const transitionLines = useRef(new Set<string>());
    const onSupplierItemTransitionChange = useCallback((lineId: string, isBlocking: boolean) => {
        if (isBlocking) transitionLines.current.add(lineId);
        else transitionLines.current.delete(lineId);
    }, []);

    const blockSubmitWhileTransitioning = () => {
        const blockedLineIds = [...transitionLines.current].filter((lineId) =>
            fields.some((field) => field.id === lineId),
        );
        transitionLines.current = new Set(blockedLineIds);
        if (blockedLineIds.length === 0) return false;
        for (const lineId of blockedLineIds) {
            const index = fields.findIndex((field) => field.id === lineId);
            form.setError(`items.${index}.item_id`, {
                type: "supplier-item-query",
                message: "Tunggu daftar item supplier selesai dimuat sebelum menyimpan.",
            });
        }
        return true;
    };

    return { onSupplierItemTransitionChange, blockSubmitWhileTransitioning };
}
