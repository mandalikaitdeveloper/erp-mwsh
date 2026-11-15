import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { itemErrorMessage } from "@/lib/utils/error";
import type { RequestItemSuppliersDTO, ResponseItemSuppliersDTO } from "@erp/shared/inventory/item/item.schema";
import { INVENTORY_FG_KEY } from "../fg.queries";
import { FG_SUPPLIER_KEY, fgSupplierQueries } from "./supplier.queries";
import * as service from "./supplier.service";

// No slug means the dialog is closed: nothing is fetched (FD10).
export function useFgSuppliers(slug: string | undefined) {
    return useQuery({
        queryKey: [FG_SUPPLIER_KEY, slug ?? "noop"],
        queryFn: slug ? fgSupplierQueries.suppliers(slug).queryFn : skipToken,
    });
}

export function useFormFgSuppliers() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void qc.invalidateQueries({ queryKey: [FG_SUPPLIER_KEY], type: "all" });
        void qc.invalidateQueries({ queryKey: [INVENTORY_FG_KEY], type: "all" });
    };

    return useMutation<ResponseItemSuppliersDTO, ApiClientError, { slug: string; body: RequestItemSuppliersDTO }>({
        mutationKey: [FG_SUPPLIER_KEY, "update"],
        mutationFn: ({ slug, body }) => service.updateSuppliers(slug, body),
        onSuccess: () => {
            setNotif({ title: "Supplier & Harga", message: "Supplier dan harga disimpan." });
            invalidate();
        },
        // 400 and 422 stay with the form fields. A coded 404 or 409 shows its Indonesian text.
        onError: (error) => {
            const text = itemErrorMessage(error);
            if (text) setError({ message: text });
            if (error.status === 404) invalidate();
        },
    });
}
