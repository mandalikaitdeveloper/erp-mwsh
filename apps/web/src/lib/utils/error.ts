import type { SetStateAction, Dispatch } from "react";
import type { ErrorState } from "@/shared/store";
import { ApiError } from "./api.error";
import { ApiClientError, apiErrorCode } from "../api";
import type { ItemErrorCode } from "@erp/shared/inventory/item/item.schema";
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
const NEUTRAL_ROLE = "ini";

// Indonesian text per item master error code (N7, ui.md "Wording"). These texts replace the server
// message. A code of another module (PRODEV_OPEN_MEMBER, FORBIDDEN, STOCK_INSUFFICIENT) keeps its
// server message.
const ITEM_ERROR_TEXT: Record<ItemErrorCode, (role: string) => string> = {
    ITEM_NOT_FOUND: () => "Barang tidak ditemukan atau sudah ada di Sampah.",
    ITEM_ROLE_ACTIVE: (role) => `Peran ${role} sudah aktif.`,
    ITEM_LAST_ROLE: () => "Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah.",
    ITEM_ROLE_IN_USE: (role) => `Peran ${role} masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus.`,
    ITEM_FRACTIONAL_OBLIGATION: () => "Peran FG tidak bisa ditambahkan: ada kewajiban dengan jumlah pecahan.",
    ITEM_ROLE_FORBIDDEN: () => "Anda tidak punya akses untuk mengubah barang ini di kedua menu.",
    ITEM_SKU_TAKEN: () => "SKU sudah dipakai barang lain.",
    ITEM_SKU_LOCKED: () => "SKU tidak bisa diubah karena barang pernah menjadi FG.",
    ITEM_DISCONTINUED: () => "Barang berstatus Discontinue tidak bisa dipesan.",
    STOCK_QTY_NOT_WHOLE: () => "Jumlah barang dengan peran FG harus bilangan bulat.",
    STOCK_HOLD_NOT_ALLOWED: () => "Stok HOLD hanya boleh di gudang QC Incoming untuk barang tanpa peran RM.",
};

function isItemErrorCode(code: string): code is ItemErrorCode {
    return Object.prototype.hasOwnProperty.call(ITEM_ERROR_TEXT, code);
}

/**
 * The Indonesian text of an item master error (N7), or undefined when the error is not one of them.
 * `role` names the role of a role action ("FG" or "RM") for the role codes.
 */
export function itemErrorMessage(error: unknown, context: { role?: "FG" | "RM" } = {}): string | undefined {
    const code = apiErrorCode(error);
    if (code === undefined || !isItemErrorCode(code)) return undefined;
    return ITEM_ERROR_TEXT[code](context.role ?? NEUTRAL_ROLE);
}

export function handleApiFormError<T extends FieldValues>(
    error: unknown,
    setError: UseFormSetError<T>,
    options?: {
        onUnmappedIssue?: (message: string) => void;
        mapPath?: (path: string | Array<string | number>) => Path<T> | null;
    },
): boolean {
    const isValidationStatus =
        error instanceof ApiClientError && (error.status === 400 || error.status === 422);
    if (!(error instanceof ApiClientError) || !isValidationStatus || !hasValidationDetails(error.body)) {
        return false;
    }

    let handled = false;
    for (const issue of error.body.details) {
        if (!isValidationIssue(issue)) continue;
        const path = Array.isArray(issue.path) ? issue.path.join(".") : issue.path;
        const mappedPath = options?.mapPath?.(issue.path) ?? (path && path.split(".").every(Boolean) ? path as Path<T> : null);
        if (mappedPath) {
            setError(mappedPath, { type: "server", message: issue.message });
            handled = true;
        } else if (options?.onUnmappedIssue) {
            options.onUnmappedIssue(issue.message);
            handled = true;
        }
    }
    return handled;
}

type ValidationIssue = { path: string | Array<string | number>; message: string };

function hasValidationDetails(body: unknown): body is { details: unknown[] } {
    if (typeof body !== "object" || body === null || !("details" in body)) {
        return false;
    }
    const details: unknown = body.details;
    return Array.isArray(details);
}

function isValidationIssue(issue: unknown): issue is ValidationIssue {
    return (
        typeof issue === "object" &&
        issue !== null &&
        "message" in issue &&
        typeof issue.message === "string" &&
        "path" in issue &&
        (typeof issue.path === "string" ||
            (Array.isArray(issue.path) &&
                issue.path.every(
                    (segment: unknown) => typeof segment === "string" || typeof segment === "number",
                )))
    );
}
