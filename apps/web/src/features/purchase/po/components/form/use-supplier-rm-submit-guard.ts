import { useCallback, useRef } from "react";
import type { FieldArrayWithId, UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormOutput, PurchaseOrderFormValues } from "./po.form.schema";

export function useSupplierRmSubmitGuard(
    form: UseFormReturn<PurchaseOrderFormValues, undefined, PurchaseOrderFormOutput>,
    fields: FieldArrayWithId<PurchaseOrderFormValues, "items", "id">[],
) {
    const transitionLines = useRef(new Set<string>());
    const onSupplierRmTransitionChange = useCallback((lineId: string, isBlocking: boolean) => {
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
            form.setError(`items.${index}.rm_slug`, {
                type: "supplier-rm-query",
                message: "Tunggu daftar RM supplier selesai dimuat sebelum menyimpan.",
            });
        }
        return true;
    };

    return { onSupplierRmTransitionChange, blockSubmitWhileTransitioning };
}
