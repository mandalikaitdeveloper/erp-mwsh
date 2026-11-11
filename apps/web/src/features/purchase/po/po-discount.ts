import type { SupplierCurrencyDTO } from "@erp/shared";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatCurrencyAmount } from "@/lib/utils";

export const DISCOUNT_EXCEEDS_MESSAGE = "Diskon melebihi nilai barang";

// A discount amount is positive on the wire; every screen shows it as a deduction (po-discount BR2, ui.md).
export const formatDeduction = (amount: number, currency: SupplierCurrencyDTO): string => `− ${formatCurrencyAmount(amount, currency)}`;

// 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL (BR3): the server refuses a discount sum above the subtotal.
export const isDiscountExceedsError = (error: unknown): boolean =>
    error instanceof ApiClientError && error.status === 422 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.PO_DISCOUNT_EXCEEDS_SUBTOTAL;
