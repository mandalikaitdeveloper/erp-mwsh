import { Prisma } from "@prisma/client";

/** The label of an RM without a barcode in every blocker and refusal text. It keeps the `id:<uuid>` form of the mapping file. */
export const rmWithoutBarcodeLabel = (name: string, id: string): string => `RM tanpa barcode ${name} (id:${id})`;

/** `<type> <label>`; the label of an RM without a barcode already names its type. */
export const itemDescription = (type: "FG" | "RM", label: string): string => (label.startsWith("RM tanpa barcode ") ? label : `${type} ${label}`);

/**
 * SQL form of the label of an RM `rm` (alias): the paired FG code (alias `pfg`, optional), the trimmed barcode, or the
 * no-barcode label. `unpaired` leaves out the paired FG code.
 */
export const rmLabelSql = (options: { paired: boolean }): Prisma.Sql => {
    const noBarcode = Prisma.sql`'RM tanpa barcode ' || rm.name || ' (id:' || rm.id || ')'`;
    return options.paired
        ? Prisma.sql`COALESCE(pfg.code, NULLIF(btrim(rm.barcode), ''), ${noBarcode})`
        : Prisma.sql`COALESCE(NULLIF(btrim(rm.barcode), ''), ${noBarcode})`;
};
