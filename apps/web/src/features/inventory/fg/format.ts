import { formatProductSize } from "@/lib/utils/product-size";

/** All FG product sizes display in ml, independently of category and UOM. */
export function formatFGSize(
    size: number | null | undefined,
    _typeName?: string | null,
): string {
    return formatProductSize(size);
}
