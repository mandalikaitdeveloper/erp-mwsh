import { useEffect, useRef } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/**
 * A server error on the warehouse belongs to the rejected saved slug. Another warehouse answers it; going back to the
 * rejected slug brings it back, because the server list still flags that value.
 */
export function useClearWarehouseError(
    form: UseFormReturn<PurchaseOrderFormValues>,
    rejected: { slug: string; message: string } | null,
): void {
    const slug = useWatch({ control: form.control, name: "destination_warehouse_slug" });
    const last = useRef(slug);
    const rejectedSlug = rejected?.slug;
    const rejectedMessage = rejected?.message;
    useEffect(() => {
        if (last.current !== slug) {
            if (rejectedSlug !== undefined && slug === rejectedSlug) form.setError("destination_warehouse_slug", { type: "server", message: rejectedMessage });
            else form.clearErrors("destination_warehouse_slug");
        }
        last.current = slug;
    }, [form, slug, rejectedSlug, rejectedMessage]);
}
