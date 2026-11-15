import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { handleApiFormError, itemErrorMessage } from "@/lib/utils/error";

const SKU_ERROR_CODES = new Set(["ITEM_SKU_TAKEN", "ITEM_SKU_LOCKED"]);

/**
 * Shows a failed RM save: validation details and SKU codes on the field (N7), every other error as a toast.
 * `fallback` is the toast text when the server sends no message.
 */
export function showRMFormError<T extends FieldValues & { sku?: unknown }>(
    error: unknown,
    setError: UseFormSetError<T>,
    toast: (error: { message: string }) => void,
    fallback: string,
): void {
    const code = apiErrorCode(error);
    if (code !== undefined && SKU_ERROR_CODES.has(code)) {
        setError("sku" as Path<T>, { type: "server", message: itemErrorMessage(error) });
        return;
    }
    if (handleApiFormError(error, setError)) return;
    toast({ message: itemErrorMessage(error) ?? (error as ApiClientError).message ?? fallback });
}
