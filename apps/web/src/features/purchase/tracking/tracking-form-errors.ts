import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import type { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";

/**
 * Shows a failed write in the form. A validation detail goes to its field when `mapField` finds a control for the
 * path, otherwise to the form-level message. Any other error shows its message at form level.
 */
export function applyTrackingApiError<T extends FieldValues>(
    error: ApiClientError,
    setError: UseFormSetError<T>,
    mapField: (path: string | Array<string | number>) => string | null,
): void {
    const unmapped: string[] = [];
    const handled = handleApiFormError(error, setError, {
        // An empty path makes `handleApiFormError` hand the issue to `onUnmappedIssue` instead of an unrendered field.
        mapPath: (path) => (mapField(path) ?? "") as Path<T>,
        onUnmappedIssue: (message) => unmapped.push(message),
    });
    // Every detail that has no control shows in one form-level message: a later detail never hides an earlier one.
    if (unmapped.length > 0) setError("root", { message: unmapped.join(" ") });
    if (!handled) setError("root", { message: error.message });
}
