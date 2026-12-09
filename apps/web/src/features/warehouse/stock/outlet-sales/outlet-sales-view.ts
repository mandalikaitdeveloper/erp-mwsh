import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";

/** A sales date (`YYYY-MM-DD`, a document date) as "05 Des 2026". The date has no time, so no zone shifts it. */
export const formatSalesDate = (value: string): string => format(parseISO(value), "dd MMM yyyy", { locale: id });

/**
 * The refusal text of a cancel that a reserved Penyimpanan Return stops (400 STOCK_INSUFFICIENT; ui.md S7g, Messages). The server text
 * says "RETURN" and "Tersedia"; the screen says "Penyimpanan Return" and "Sisa". The Sisa is `available_qty` of the first refused entry,
 * as the server text names the first one. The details carry the outlet id and the import detail has no outlet id, so the text names no
 * outlet. Returns null when the details hold no usable entry: the caller keeps the server text.
 */
export const outletSalesCancelRefusalText = (body: unknown): string | null => {
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return null;
    const first: unknown = body.details[0];
    if (typeof first !== "object" || first === null || !("available_qty" in first)) return null;
    const sisa = first.available_qty;
    if (typeof sisa !== "number" || !Number.isFinite(sisa)) return null;
    return `Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: ${sisa}).`;
};
