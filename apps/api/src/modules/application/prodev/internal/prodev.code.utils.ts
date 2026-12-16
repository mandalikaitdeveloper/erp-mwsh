import { prodevGroupAbbreviation } from "@erp/shared/prodev/prodev.fields";

/** The reference SKU up to its first `-`; a SKU without `-` stays whole (S9a BR4). */
const skuPrefix = (sku: string): string => {
    const dash = sku.indexOf("-");
    return dash < 0 ? sku : sku.slice(0, dash);
};

/** The suggested SKU of a new FG item: `<reference prefix>-<abbreviation>`, as PW110E-HOL + MAG → PW110E-MAG (S9a BR4, AC6). */
export const suggestSku = (referenceSku: string, abbreviation: string): string =>
    `${skuPrefix(referenceSku)}-${abbreviation}`;

/** The text after the first `-` of a SKU; null when there is none or it is not a valid abbreviation (S9a BR4). */
export const abbreviationOf = (sku: string): string | null => {
    const dash = sku.indexOf("-");
    if (dash < 0) return null;
    const parsed = prodevGroupAbbreviation.safeParse(sku.slice(dash + 1));
    return parsed.success ? parsed.data : null;
};
