import { Prisma } from "@prisma/client";
import { formatRatio, quantityInItemUnit, type RatioText } from "@erp/shared/lib/unit-ratio";
import { ValidationError } from "./errors.js";

// BR15 (S4-2b N8): one rule for the PO line and the QC receive. The module code picks the error code; the status stays 422.

/**
 * The item-unit quantity (quantity × n ÷ d) is whole for an FG item and has at most 2 decimals for an RM item. A quantity
 * whose conversion breaks this is refused with 422; nothing is rounded. Returns the exact value.
 */
export const itemUnitQuantity = (
    item: { readonly type: "FG" | "RM"; readonly unit: { readonly name: string } },
    quantity: number | string,
    ratio: RatioText,
    lineUnitName: string,
    path: Array<string | number>,
    code?: string,
): Prisma.Decimal => {
    const exact = quantityInItemUnit(quantity, ratio);
    const scale = item.type === "FG" ? 1n : 100n;
    if ((exact.n * scale) % exact.d !== 0n) {
        const rule = item.type === "FG" ? "bilangan bulat" : "paling banyak 2 desimal";
        const message = `Jumlah ${quantity} ${lineUnitName} = ${formatRatio(exact)} ${item.unit.name}; jumlah dalam satuan item harus ${rule}`;
        throw new ValidationError(message, [{ path, message }], 422, code);
    }
    return new Prisma.Decimal(exact.n.toString()).div(exact.d.toString());
};
