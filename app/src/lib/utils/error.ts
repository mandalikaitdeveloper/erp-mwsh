import type { SetStateAction, Dispatch } from "react";
import type { ErrorState } from "@/shared/store";
import { ApiError } from "./api.error";
import { ApiClientError } from "../api";
import type { UseFormSetError, FieldValues, Path } from "react-hook-form";

export type ResponseError = {
    status: number;
    response: {
        data: {
            message: string;
            details?: Array<{ path: string | string[]; message: string }>;
        };
    };
};

export function FetchError(
    err: ResponseError | ApiClientError,
    setErr: Dispatch<SetStateAction<ErrorState>>,
) {
    if (err instanceof ApiError) {
        if (err.status === 429) {
            setErr({
                message: "Anda terlalu sering melakukan permintaan, coba lagi setelah 5 menit",
            });
            return;
        }
        setErr({ message: err.message });
        return;
    }

    // apiFetch melempar ApiClientError (bukan bentuk axios err.response) — message = pesan backend
    if (err instanceof ApiClientError) {
        if (err.status === 429) {
            setErr({
                message: "Anda terlalu sering melakukan permintaan, coba lagi setelah 5 menit",
            });
            return;
        }
        const body = err.body as
            | { details?: Array<{ path: string | string[]; message: string }> }
            | null
            | undefined;
        setErr({
            message: err.message || "Terjadi kesalahan. Silakan coba lagi.",
            details: body?.details?.map((d) => ({
                path: Array.isArray(d.path) ? d.path.join(".") : d.path,
                message: d.message,
            })),
        });
        return;
    }

    setErr({
        message: err.response?.data?.message || "Terjadi kesalahan. Silakan coba lagi.",
        details: err.response?.data?.details?.map((d) => ({
            path: Array.isArray(d.path) ? d.path.join(".") : d.path,
            message: d.message,
        })),
    });
}

/**
 * Maps backend validation errors (400) to react-hook-form fields.
 * Expects ApiClientError with body.details containing Zod-like issues.
 */
export function handleApiFormError<T extends FieldValues>(
    error: unknown,
    setError: UseFormSetError<T>,
) {
    if (error instanceof ApiClientError && error.status === 400 && error.body) {
        const body = error.body as { details?: Array<{ path: string[]; message: string }> };
        if (body.details && Array.isArray(body.details)) {
            body.details.forEach((issue) => {
                const path = issue.path[issue.path.length - 1];
                if (path) {
                    setError(path as Path<T>, {
                        type: "server",
                        message: issue.message,
                    });
                }
            });
            return true;
        }
    }
    return false;
}
