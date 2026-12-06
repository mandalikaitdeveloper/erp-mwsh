import type { Path, UseFormReturn } from "react-hook-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { stockInsufficientAvailable, stockInsufficientRemainderMessage } from "../stock/stock-insufficient";
import type { DisposalFormValues } from "./disposal-form.schema";

const CODE_MESSAGES: Record<string, string> = {
    STOCK_DISPOSAL_ATTACHMENT_REQUIRED: "Unggah minimal satu lampiran bukti sebelum menyetujui",
    STALE_VERSION: "Dokumen berubah. Muat ulang.",
    DISPOSAL_STATUS: "Pemusnahan ini tidak lagi menunggu persetujuan. Muat ulang.",
};
const FIELD_CODES: Record<string, Path<DisposalFormValues> | undefined> = {
    STOCK_DATE_INVALID: "occurred_on",
    STOCK_LOCATION_INVALID: "location_slug",
};
const FORM_FIELDS = ["location_slug", "occurred_on", "reason", "notes"];

/** The text of a refused approve, cancel, or upload: the known code first, then the server message (a frozen Gudang, S7c2), then the fallback. */
export function disposalActionMessage(error: unknown, fallback: string): string {
    const code = apiErrorCode(error);
    if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
    return error instanceof ApiClientError && error.message ? error.message : fallback;
}

function insufficientLine(error: unknown): number | null {
    const body = error instanceof ApiClientError ? error.body : null;
    const details = typeof body === "object" && body !== null && "details" in body && Array.isArray(body.details) ? body.details : [];
    const index: unknown = details[0]?.index;
    return typeof index === "number" ? index : null;
}

/**
 * Shows a refused save where the user can fix it (DS-M01): a quantity above Sisa on its line, the date or the Gudang on
 * their field, a stale version in the form message, and anything else in `setMessage`. A 429 is the caller's toast.
 */
export function applyDisposalRejection(error: unknown, form: UseFormReturn<DisposalFormValues>, setMessage: (message: string) => void): void {
    const code = apiErrorCode(error);
    if (code === "STOCK_INSUFFICIENT") {
        const text = stockInsufficientRemainderMessage("Reject", stockInsufficientAvailable(error, 0));
        const line = insufficientLine(error);
        if (line !== null) form.setError(`lines.${line}.qty` as Path<DisposalFormValues>, { type: "server", message: text });
        else setMessage(text);
        return;
    }
    if (code && CODE_MESSAGES[code]) {
        setMessage(CODE_MESSAGES[code]);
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
            if (/^lines\.\d+\.(qty|item_id)$/.test(name)) return name as Path<DisposalFormValues>;
            return FORM_FIELDS.includes(name) ? (name as Path<DisposalFormValues>) : null;
        },
        onUnmappedIssue: setMessage,
    });
    if (!handled) setMessage(disposalActionMessage(error, "Pemusnahan belum tersimpan. Periksa isian lalu coba lagi."));
}
