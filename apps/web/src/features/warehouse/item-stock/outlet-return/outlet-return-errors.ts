import type { Path, UseFormReturn } from "react-hook-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import type { OutletReturnFormValues } from "./outlet-return-form.schema";

const FIELD_CODES: Record<string, Path<OutletReturnFormValues> | undefined> = {
    STOCK_DATE_INVALID: "occurred_on",
    STOCK_LOCATION_INVALID: "location_slug",
};
const FORM_FIELDS = ["location_slug", "outlet_slug", "occurred_on", "reason", "notes"];

/**
 * Shows a refused receipt where the user can fix it (DS-M01): the outlet, the date, or the Gudang on their field, a
 * line detail on its line, and anything else in `setMessage` (AC133). A 429 is the caller's toast, not a form error.
 */
export function applyOutletReturnRejection(error: unknown, form: UseFormReturn<OutletReturnFormValues>, setMessage: (message: string) => void): void {
    const code = apiErrorCode(error);
    if (code === "STOCK_OUTLET_NOT_SUPPLIED") {
        form.setError("outlet_slug", { type: "server", message: "Outlet ini tidak dipasok gudang terpilih" });
        return;
    }
    const field = code ? FIELD_CODES[code] : undefined;
    if (field && error instanceof ApiClientError) {
        form.setError(field, { type: "server", message: error.message });
        return;
    }
    const handled = handleApiFormError(error, form.setError, {
        mapPath: (path) => {
            const name = Array.isArray(path) ? path.join(".") : path;
            if (/^lines\.\d+\.(qty|item_id)$/.test(name)) return name as Path<OutletReturnFormValues>;
            return FORM_FIELDS.includes(name) ? (name as Path<OutletReturnFormValues>) : null;
        },
        onUnmappedIssue: setMessage,
    });
    if (!handled) setMessage(error instanceof ApiClientError && error.message ? error.message : "Retur outlet belum tersimpan. Periksa isian lalu coba lagi.");
}
