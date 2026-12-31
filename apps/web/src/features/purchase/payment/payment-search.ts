import {
    QueryPurchasePaymentForecastSchema,
    QueryPurchasePaymentPaymentFieldsSchema,
    QueryPurchasePaymentTermFieldsSchema,
    zPaymentMonth,
    type QueryPurchasePaymentForecastDTO,
    type QueryPurchasePaymentPaymentFieldsDTO,
    type QueryPurchasePaymentTermFieldsDTO,
} from "@erp/shared/purchase/payment/payment.schema";

/**
 * URL search of `/purchase/payment` (ui.md → Page header and filter row). The lists are infinite (BR23, FD04), so the
 * URL never holds `page` or `take`. Each field is kept when valid and dropped otherwise, so a hand-edited link or a bell
 * link opens the page with defaults, not an error page.
 */
export const PAYMENT_TABS = ["terms", "payments", "invoices", "forecast"] as const;
export type PaymentTab = (typeof PAYMENT_TABS)[number];

export type PaymentSearch = {
    tab: PaymentTab;
    search?: string;
    category?: QueryPurchasePaymentTermFieldsDTO["category"];
    supplier_slug?: string;
    currency?: QueryPurchasePaymentTermFieldsDTO["currency"];
    /** Every tab but `forecast`; the default is `open`. */
    set?: "open" | "all";
    /** Tab `terms` only. */
    status?: QueryPurchasePaymentTermFieldsDTO["status"];
    due_from?: string;
    due_to?: string;
    /** Tabs `terms` and `invoices`: `YYYY-MM`; empty means all months. Never together with a due range (BR25, BR29). */
    due_month?: string;
    /** Tab `payments` only: `YYYY-MM`; empty means all months (BR28). */
    paid_month?: string;
    /** Tab `invoices` only; the default `all` is not written. */
    invoice?: "missing" | "present";
    /** Tab `forecast` only: `YYYY-MM`, never before the current month. */
    month?: string;
};

const shape = QueryPurchasePaymentTermFieldsSchema.shape;
const forecastShape = QueryPurchasePaymentForecastSchema.shape;
const paymentShape = QueryPurchasePaymentPaymentFieldsSchema.shape;

const recordOf = (search: unknown): Record<string, unknown> => (typeof search === "object" && search !== null ? { ...search } : {});

/** The current month `YYYY-MM` in Asia/Jakarta (UTC+7, no daylight saving). */
export function currentPaymentMonth(now: Date = new Date()): string {
    return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

/** The router reads `?search=123` as a number; the term is text. Empty, too long, or not text: dropped. */
function searchTextOf(value: unknown): string | undefined {
    const raw = typeof value === "number" ? String(value) : value;
    const result = shape.search.safeParse(raw);
    return result.success && result.data !== "" ? result.data : undefined;
}

function monthOf(value: unknown, now: Date): string {
    const current = currentPaymentMonth(now);
    const parsed = zPaymentMonth.safeParse(value);
    return parsed.success && parsed.data >= current ? parsed.data : current;
}

export function parsePaymentSearch(search: unknown, now: Date = new Date()): PaymentSearch {
    const record = recordOf(search);
    const tab = PAYMENT_TABS.find((candidate) => candidate === record.tab) ?? "terms";
    const picked: PaymentSearch = { tab };

    const text = searchTextOf(record.search);
    if (text !== undefined) picked.search = text;
    const category = shape.category.safeParse(record.category);
    if (category.success && category.data !== undefined) picked.category = category.data;
    const supplier = forecastShape.supplier_slug.safeParse(record.supplier_slug);
    if (supplier.success && supplier.data !== undefined) picked.supplier_slug = supplier.data;
    const currency = shape.currency.safeParse(record.currency);
    if (currency.success && currency.data !== undefined) picked.currency = currency.data;

    if (tab === "forecast") {
        picked.month = monthOf(record.month, now);
        return picked;
    }

    const set = shape.set.safeParse(record.set);
    picked.set = set.success ? set.data : "open";

    if (tab === "payments") {
        const paidMonth = paymentShape.paid_month.safeParse(record.paid_month);
        if (paidMonth.success && paidMonth.data !== undefined) picked.paid_month = paidMonth.data;
        return picked;
    }

    const dueMonth = shape.due_month.safeParse(record.due_month);
    if (dueMonth.success && dueMonth.data !== undefined) picked.due_month = dueMonth.data;

    if (tab === "terms") {
        const status = shape.status.safeParse(record.status);
        if (status.success && status.data !== undefined) picked.status = status.data;
        const from = shape.due_from.safeParse(record.due_from);
        const to = shape.due_to.safeParse(record.due_to);
        const dueFrom = from.success ? from.data : undefined;
        const dueTo = to.success ? to.data : undefined;
        const reversed = dueFrom !== undefined && dueTo !== undefined && dueFrom > dueTo;
        // One link with both keeps the month (BR29).
        if (!reversed && picked.due_month === undefined) {
            if (dueFrom !== undefined) picked.due_from = dueFrom;
            if (dueTo !== undefined) picked.due_to = dueTo;
        }
    }
    if (tab === "invoices" && (record.invoice === "missing" || record.invoice === "present")) picked.invoice = record.invoice;
    return picked;
}

/**
 * Search after the user picks a tab: the shared filters stay, the filters of the old tab go (ui.md → Tabs). The due month
 * is shared by `terms` and `invoices`; the parser drops it on the other tabs.
 */
export function paymentSearchForTab(current: PaymentSearch, tab: PaymentTab, now: Date = new Date()): PaymentSearch {
    const { search, category, supplier_slug, currency, set, due_month } = current;
    return parsePaymentSearch({ tab, search, category, supplier_slug, currency, set, due_month }, now);
}

/** The shared filters of the summary, terms, and payments reads, without the tab-only keys. */
export function paymentListFilters(search: PaymentSearch): Omit<QueryPurchasePaymentTermFieldsDTO, "page" | "take" | "status" | "invoice" | "due_from" | "due_to" | "due_month"> {
    return {
        ...(search.search ? { search: search.search } : {}),
        ...(search.category ? { category: search.category } : {}),
        ...(search.supplier_slug ? { supplier_slug: search.supplier_slug } : {}),
        ...(search.currency ? { currency: search.currency } : {}),
        set: search.set ?? "open",
    };
}

/** The filters of the summary, term, and invoice reads: the cards and the list count the same due month (BR26). */
export function paymentDueFilters(search: PaymentSearch): ReturnType<typeof paymentListFilters> & Pick<QueryPurchasePaymentTermFieldsDTO, "due_month"> {
    return { ...paymentListFilters(search), ...(search.due_month ? { due_month: search.due_month } : {}) };
}

/** The filters of the payment history read; the paid month never reaches the cards (BR28). */
export function paymentHistoryFilters(search: PaymentSearch): ReturnType<typeof paymentListFilters> & Pick<QueryPurchasePaymentPaymentFieldsDTO, "paid_month"> {
    return { ...paymentListFilters(search), ...(search.paid_month ? { paid_month: search.paid_month } : {}) };
}

/** The forecast read has no `set`: it always lists the unpaid terms of the month. */
export function paymentForecastFilters(search: PaymentSearch, now: Date = new Date()): QueryPurchasePaymentForecastDTO {
    return {
        ...(search.search ? { search: search.search } : {}),
        ...(search.category ? { category: search.category } : {}),
        ...(search.supplier_slug ? { supplier_slug: search.supplier_slug } : {}),
        ...(search.currency ? { currency: search.currency } : {}),
        month: search.month ?? currentPaymentMonth(now),
    };
}
