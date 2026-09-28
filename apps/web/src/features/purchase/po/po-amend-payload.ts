import {
    RequestPurchaseOrderSchema,
    type RequestPurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";

type DateValue = Date | string | null | undefined;
type PaymentTermValue = {
    slug?: string;
    percent_of_total: number;
    due_date: DateValue;
};

export type PurchaseOrderAmendPayloadInput = {
    expectedVersion: number;
    reason: string;
    initialExpectedDeliveryDate: DateValue;
    currentExpectedDeliveryDate: DateValue;
    initialPaymentTerms: readonly PaymentTermValue[];
    currentPaymentTerms: readonly PaymentTermValue[];
};
type PurchaseOrderAmendPayload = Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">>
    & Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">;

const dateKey = (value: DateValue): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toISOString().slice(0, 10);
};

const termsEqual = (left: readonly PaymentTermValue[], right: readonly PaymentTermValue[]): boolean =>
    left.length === right.length && left.every((term, index) => {
        const other = right[index];
        return other !== undefined
            && term.slug === other.slug
            && term.percent_of_total === other.percent_of_total
            && dateKey(term.due_date) === dateKey(other.due_date);
    });

export function buildPurchaseOrderAmendPayload(input: PurchaseOrderAmendPayloadInput): PurchaseOrderAmendPayload {
    const payload: Record<string, unknown> = {
        expected_version: input.expectedVersion,
        reason: input.reason.trim(),
    };
    if (dateKey(input.initialExpectedDeliveryDate) !== dateKey(input.currentExpectedDeliveryDate)) {
        payload.expected_delivery_date = dateKey(input.currentExpectedDeliveryDate) === null
            ? null
            : input.currentExpectedDeliveryDate;
    }
    if (!termsEqual(input.initialPaymentTerms, input.currentPaymentTerms)) {
        payload.payment_terms = input.currentPaymentTerms.map((term) => ({
            ...(term.slug === undefined ? {} : { slug: term.slug }),
            percent_of_total: term.percent_of_total,
            due_date: term.due_date,
        }));
    }
    const parsed = RequestPurchaseOrderSchema.parse(payload);
    if (parsed.expected_version === undefined || parsed.reason === undefined) {
        throw new Error("Data amend tidak lengkap");
    }
    return {
        ...parsed,
        expected_version: parsed.expected_version,
        reason: parsed.reason,
    };
}
