import { Prisma } from "@prisma/client";
import type { z } from "zod";
import type { PurchaseOrderCategoryDTO, SupplierCurrencyDTO } from "@erp/shared/enums";
import {
    derivePaymentTermStatus,
    forecastPeriods,
    paymentDaysBetween,
    paymentTermFlags,
    type PurchasePaymentTermStatusDTO,
} from "@erp/shared/purchase/payment/payment-term-status";
import prisma from "../../../../config/prisma.js";
import { jakartaDay } from "../../../../lib/business-day.js";
import { ForbiddenError, ValidationError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ITEM_PO_ONLY_WHERE,
    MUTABLE_ORDERED_PO_STATUSES,
    derivePurchaseOrderCategory,
    purchaseOrderCategoriesForAction,
    supplierCategoryWhere,
} from "../internal/purchase-order.shared.js";
import type {
    PurchasePaymentAmountDTO,
    PurchasePaymentTermAmountDTO,
    QueryPurchasePaymentForecastSchema,
    QueryPurchasePaymentPaymentSchema,
    QueryPurchasePaymentSummarySchema,
    QueryPurchasePaymentSupplierSchema,
    QueryPurchasePaymentTermSchema,
    ResponsePurchasePaymentForecastDTO,
    ResponsePurchasePaymentPaymentListDTO,
    ResponsePurchasePaymentSummaryDTO,
    ResponsePurchasePaymentSupplierListDTO,
    ResponsePurchasePaymentTermDTO,
    ResponsePurchasePaymentTermListDTO,
} from "./payment.schema.js";

// Purchase Payment reads (docs/modules/purchase/payment, BR1–BR9, BR22, BR23). The five reads write nothing (BR16).
// "Today" is `jakartaDay(now)`, read once per call. The term status comes only from the shared `derivePaymentTermStatus`
// (BR3). The cards and the forecast sum every filtered row; only the term list and the payment history cut a page (BR23).
// Every read runs in one read-only RepeatableRead snapshot, so a total never disagrees with its rows (S05).

type Actor = RequestUser;
type Db = Prisma.TransactionClient;
type SummaryQuery = z.output<typeof QueryPurchasePaymentSummarySchema>;
type TermQuery = z.output<typeof QueryPurchasePaymentTermSchema>;
type PaymentQuery = z.output<typeof QueryPurchasePaymentPaymentSchema>;
type ForecastQuery = z.output<typeof QueryPurchasePaymentForecastSchema>;
type SupplierQuery = z.output<typeof QueryPurchasePaymentSupplierSchema>;

interface PoFilter {
    search?: string | undefined;
    category?: PurchaseOrderCategoryDTO | undefined;
    currency?: SupplierCurrencyDTO | undefined;
    supplier_slug?: string | undefined;
}

const ZERO = new Prisma.Decimal(0);
const toNumber = (value: Prisma.Decimal): number => Number(value.toFixed(2));
const dayText = (value: Date): string => value.toISOString().slice(0, 10);

const readSnapshot = <T>(read: (db: Db) => Promise<T>): Promise<T> =>
    prisma.$transaction(async (db) => {
        await db.$executeRaw`SET TRANSACTION READ ONLY`;
        return read(db);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 30_000 });

/** The categories the token can read. Without any, the page data stays closed (S05, BR17). */
const readableCategories = (actor: Actor): PurchaseOrderCategoryDTO[] => {
    const categories = purchaseOrderCategoriesForAction(actor, "read");
    if (categories.length === 0) throw new ForbiddenError("Akses baca kategori Purchase Order diperlukan");
    return categories;
};

/** A valid category filter outside the token scope is an empty result, not an error (AB1). */
const scopedCategories = (actor: Actor, requested: PurchaseOrderCategoryDTO | undefined): PurchaseOrderCategoryDTO[] => {
    const categories = readableCategories(actor);
    return requested ? categories.filter((category) => category === requested) : categories;
};

/**
 * BR1: the listed PO. A PO with an old `rm_id` line is not listed, as in the PO list (po BR3).
 * Prisma escapes `%` and `_` in `contains`, so a search never acts as a pattern.
 */
const listedPoWhere = (filter: PoFilter, categories: readonly PurchaseOrderCategoryDTO[]): Prisma.PurchaseOrderWhereInput => ({
    ...ITEM_PO_ONLY_WHERE,
    status: { in: [...MUTABLE_ORDERED_PO_STATUSES] },
    supplier: { ...supplierCategoryWhere(categories), ...(filter.supplier_slug && { slug: filter.supplier_slug }) },
    ...(filter.currency && { currency: filter.currency }),
    ...(filter.search && {
        OR: [
            { po_number: { contains: filter.search, mode: "insensitive" } },
            { supplier: { name: { contains: filter.search, mode: "insensitive" } } },
        ],
    }),
});

/** The columns that the cards and the rows need, and no more (S22). The payment history reads no term. */
const poBaseSelect = {
    id: true, slug: true, po_number: true, po_number_sort: true, currency: true,
    supplier_payable_amount: true, supplier_payable_amount_idr: true,
    supplier: { select: { slug: true, name: true, is_fragrance: true, source: true } },
} satisfies Prisma.PurchaseOrderSelect;

const poWithTermsSelect = {
    ...poBaseSelect,
    payment_terms: {
        orderBy: { sort_order: "asc" },
        select: { slug: true, sort_order: true, due_date: true, amount: true, amount_idr: true, paid_amount: true, paid_amount_idr: true },
    },
} satisfies Prisma.PurchaseOrderSelect;

type PoRecord = Prisma.PurchaseOrderGetPayload<{ select: typeof poWithTermsSelect }>;

interface ListedPo extends PoRecord {
    category: PurchaseOrderCategoryDTO;
    paid: Prisma.Decimal;
    paid_idr: Prisma.Decimal;
    remaining: Prisma.Decimal;
    remaining_idr: Prisma.Decimal;
}

/**
 * BR22: the listed PO of the filters. `open` keeps a PO with a payment remainder above 0 (supplier payable − Σ active
 * payments); `all` keeps every listed PO. One query for the PO and one grouped query for their active payments.
 * Bound: one row per listed PO of the token categories and filters (the open PO by default), and with `withTerms` their terms.
 * The cards and the forecast sum every filtered row (BR23), so no cap applies; the statement count stays constant (D09).
 */
const loadListedPo = async (
    db: Db, filter: PoFilter, categories: readonly PurchaseOrderCategoryDTO[], set: "open" | "all", withTerms = true,
): Promise<ListedPo[]> => {
    if (categories.length === 0) return [];
    const where = listedPoWhere(filter, categories);
    const found = await db.purchaseOrder.findMany({ where, select: withTerms ? poWithTermsSelect : poBaseSelect });
    const records: PoRecord[] = found.map((record) => ({ payment_terms: [], ...record }));
    const sums = await db.purchaseOrderPayment.groupBy({ by: ["po_id"], where: { status: "ACTIVE", po: where }, _sum: { amount: true, amount_idr: true } });
    const paidByPo = new Map(sums.map((row) => [row.po_id, { amount: row._sum.amount ?? ZERO, amount_idr: row._sum.amount_idr ?? ZERO }]));
    const listed = records.map((record): ListedPo => {
        const paid = paidByPo.get(record.id) ?? { amount: ZERO, amount_idr: ZERO };
        return {
            ...record,
            category: derivePurchaseOrderCategory(record.supplier),
            paid: paid.amount,
            paid_idr: paid.amount_idr,
            remaining: record.supplier_payable_amount.sub(paid.amount),
            remaining_idr: record.supplier_payable_amount_idr.sub(paid.amount_idr),
        };
    });
    return set === "all" ? listed : listed.filter((po) => po.remaining.gt(0));
};

// ─── Terms of the listed PO ──────────────────────────────────────────────────

interface TermFact {
    po: ListedPo;
    term_slug: string | null;
    term_number: number | null;
    term_count: number;
    due_date: string | null;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
    paid_amount: Prisma.Decimal;
    paid_amount_idr: Prisma.Decimal;
    status: PurchasePaymentTermStatusDTO;
}

/** One fact per term; a PO without terms gives one `NOT_SCHEDULED` fact that carries the PO amounts (BR1, BR22). */
const termFacts = (pos: readonly ListedPo[], today: string): TermFact[] => pos.flatMap((po): TermFact[] => {
    if (po.payment_terms.length === 0) {
        return [{
            po, term_slug: null, term_number: null, term_count: 0, due_date: null,
            amount: po.supplier_payable_amount, amount_idr: po.supplier_payable_amount_idr, paid_amount: po.paid, paid_amount_idr: po.paid_idr,
            status: "NOT_SCHEDULED",
        }];
    }
    return po.payment_terms.map((term, index): TermFact => {
        const due = dayText(term.due_date);
        return {
            po, term_slug: term.slug, term_number: index + 1, term_count: po.payment_terms.length, due_date: due,
            amount: term.amount, amount_idr: term.amount_idr, paid_amount: term.paid_amount, paid_amount_idr: term.paid_amount_idr,
            status: derivePaymentTermStatus({ due_date: due, amount: toNumber(term.amount), paid_amount: toNumber(term.paid_amount) }, today),
        };
    });
});

/** BR25, BR27: true without a month filter; a fact without a due date is never in a month. */
const isDueIn = (fact: TermFact, month: string | undefined): boolean => month === undefined || fact.due_date?.slice(0, 7) === month;

const remainingOf = (fact: TermFact): Prisma.Decimal => fact.amount.sub(fact.paid_amount);
const remainingIdrOf = (fact: TermFact): Prisma.Decimal => fact.amount_idr.sub(fact.paid_amount_idr);

interface AmountEntry {
    currency: SupplierCurrencyDTO;
    amount: Prisma.Decimal;
    amount_idr: Prisma.Decimal;
}

/**
 * BR6: one line per currency, never added across currencies; `amount_idr` adds the stored IDR values (the locked rate of
 * each PO). `currencies` forces a line, with 0, for a currency that has no entry.
 */
const amountOf = (entries: readonly AmountEntry[], currencies: readonly SupplierCurrencyDTO[] = []): PurchasePaymentAmountDTO => {
    const lines = new Map<SupplierCurrencyDTO, Prisma.Decimal>(currencies.map((currency) => [currency, ZERO]));
    let amountIdr = ZERO;
    entries.forEach((entry) => {
        lines.set(entry.currency, (lines.get(entry.currency) ?? ZERO).add(entry.amount));
        amountIdr = amountIdr.add(entry.amount_idr);
    });
    return {
        lines: [...lines.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([currency, amount]) => ({ currency, amount: toNumber(amount) })),
        amount_idr: toNumber(amountIdr),
    };
};

const termAmountOf = (facts: readonly TermFact[], currencies: readonly SupplierCurrencyDTO[] = []): PurchasePaymentTermAmountDTO => ({
    ...amountOf(facts.map((fact) => ({ currency: fact.po.currency, amount: remainingOf(fact), amount_idr: remainingIdrOf(fact) })), currencies),
    term_count: facts.length,
});

// ─── Cards ───────────────────────────────────────────────────────────────────

interface TotalRow {
    currency: SupplierCurrencyDTO;
    value: Prisma.Decimal;
    value_idr: Prisma.Decimal;
    paid: Prisma.Decimal;
    paid_idr: Prisma.Decimal;
}

const poTotal = (po: ListedPo): TotalRow => ({
    currency: po.currency, value: po.supplier_payable_amount, value_idr: po.supplier_payable_amount_idr, paid: po.paid, paid_idr: po.paid_idr,
});
const termTotal = (fact: TermFact): TotalRow => ({
    currency: fact.po.currency, value: fact.amount, value_idr: fact.amount_idr, paid: fact.paid_amount, paid_idr: fact.paid_amount_idr,
});

/**
 * BR5, BR6, BR22: six cards over the listed PO of the filters, all rows, in one snapshot. With `due_month` every card,
 * the three totals included, counts only the terms due in that month (BR26).
 */
export const getSummary = async (query: SummaryQuery, actor: Actor, now: Date = new Date()): Promise<ResponsePurchasePaymentSummaryDTO> => {
    const categories = scopedCategories(actor, query.category);
    const today = dayText(jakartaDay(now));
    const pos = await readSnapshot((db) => loadListedPo(db, query, categories, query.set));
    const facts = termFacts(pos, today).filter((fact) => isDueIn(fact, query.due_month));
    const totals = query.due_month === undefined ? pos.map(poTotal) : facts.map(termTotal);
    const currencies = [...new Set(totals.map((row) => row.currency))];
    const byStatus = (status: PurchasePaymentTermStatusDTO): TermFact[] => facts.filter((fact) => fact.status === status);
    return {
        total_value: amountOf(totals.map((row) => ({ currency: row.currency, amount: row.value, amount_idr: row.value_idr })), currencies),
        total_paid: amountOf(totals.map((row) => ({ currency: row.currency, amount: row.paid, amount_idr: row.paid_idr })), currencies),
        outstanding: amountOf(totals.map((row) => ({ currency: row.currency, amount: row.value.sub(row.paid), amount_idr: row.value_idr.sub(row.paid_idr) })), currencies),
        due_today: termAmountOf(byStatus("DUE_TODAY"), currencies),
        upcoming: termAmountOf(byStatus("UPCOMING"), currencies),
        overdue: termAmountOf(byStatus("OVERDUE"), currencies),
        as_of: today,
    };
};

// ─── Term list ───────────────────────────────────────────────────────────────

const compare = (a: string | number, b: string | number): number => (a < b ? -1 : a > b ? 1 : 0);
/** Nulls sort last. */
const compareNullable = (a: string | number | null, b: string | number | null): number =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : compare(a, b);

/** Due date ascending (no term last), PO number, term number, PO slug (api.md → GET /terms). */
const sortTermRows = <T extends { fact: TermFact }>(rows: readonly T[]): T[] => [...rows].sort((a, b) =>
    compareNullable(a.fact.due_date, b.fact.due_date)
    || compare(a.fact.po.po_number_sort ?? a.fact.po.po_number ?? "", b.fact.po.po_number_sort ?? b.fact.po.po_number ?? "")
    || compareNullable(a.fact.term_number, b.fact.term_number)
    || compare(a.fact.po.slug, b.fact.po.slug));

type InvoiceRecord = { po_id: string; term_slug: string; slug: string; invoice_number: string | null; invoice_date: Date | null; title: string };
type InvoiceMap = Map<string, InvoiceRecord[]>;

/** Active SUPPLIER_INVOICE documents of the matching rows, grouped by `po_id:term_slug` (BR9, A4). */
const loadInvoices = async (db: Db, where: Prisma.PurchaseOrderPaymentTermDocumentWhereInput): Promise<InvoiceMap> => {
    const documents = await db.purchaseOrderPaymentTermDocument.findMany({
        where: { ...where, document_type: "SUPPLIER_INVOICE", deleted_at: null },
        orderBy: [{ created_at: "asc" }, { slug: "asc" }],
        select: { po_id: true, term_slug: true, slug: true, invoice_number: true, invoice_date: true, title: true },
    });
    const grouped: InvoiceMap = new Map();
    documents.forEach((document) => {
        const key = `${document.po_id}:${document.term_slug}`;
        grouped.set(key, [...(grouped.get(key) ?? []), document]);
    });
    return grouped;
};

/** BR1, BR3, BR9, BR22, BR23: the term rows of the filtered PO, one page, with the total of every filtered row. */
export const listTerms = async (query: TermQuery, actor: Actor, now: Date = new Date()): Promise<ResponsePurchasePaymentTermListDTO> => {
    const categories = scopedCategories(actor, query.category);
    const { skip, take } = GetPagination(query.page, query.take);
    const today = dayText(jakartaDay(now));
    const { sorted, total } = await readSnapshot(async (db) => {
        const listed = await loadListedPo(db, query, categories, query.set);
        const facts = termFacts(listed, today).filter((fact) => {
            if (query.status && fact.status !== query.status) return false;
            if (!isDueIn(fact, query.due_month)) return false;
            if (query.invoice !== undefined && fact.due_date === null) return false;
            if ((query.due_from || query.due_to) && fact.due_date === null) return false;
            if (query.due_from && fact.due_date !== null && fact.due_date < query.due_from) return false;
            if (query.due_to && fact.due_date !== null && fact.due_date > query.due_to) return false;
            return true;
        });
        const attach = (invoices: InvoiceMap, source: readonly TermFact[]) => source.map((fact) => {
            const termInvoices = fact.term_slug === null ? [] : invoices.get(`${fact.po.id}:${fact.term_slug}`) ?? [];
            const flags = paymentTermFlags({
                amount: toNumber(fact.amount), paid_amount: toNumber(fact.paid_amount), status: fact.status, has_invoice: termInvoices.length > 0,
            });
            return { fact, termInvoices, flags };
        });
        if (query.invoice !== undefined) {
            // The invoice filter needs the flag of every term, so the documents of the filtered PO are read once, by relation.
            const invoices = await loadInvoices(db, { po: { is: listedPoWhere(query, categories) } });
            const rows = attach(invoices, facts).filter(({ termInvoices, flags }) =>
                query.invoice === "all" || (query.invoice === "missing" ? flags.missing_invoice : termInvoices.length > 0));
            return { sorted: sortTermRows(rows).slice(skip, skip + take), total: rows.length };
        }
        // Without an invoice filter only the page rows need their documents: at most `take` terms (D10).
        const page = sortTermRows(facts.map((fact) => ({ fact }))).slice(skip, skip + take).map(({ fact }) => fact);
        const invoices = page.length === 0 ? new Map() : await loadInvoices(db, {
            po_id: { in: [...new Set(page.map((fact) => fact.po.id))] },
            term_slug: { in: page.flatMap((fact) => (fact.term_slug === null ? [] : [fact.term_slug])) },
        });
        return { sorted: attach(invoices, page), total: facts.length };
    });
    const items = sorted.map(({ fact, termInvoices, flags }): ResponsePurchasePaymentTermDTO => ({
        po: { slug: fact.po.slug, po_number: fact.po.po_number },
        supplier: { slug: fact.po.supplier.slug, name: fact.po.supplier.name },
        category: fact.po.category,
        currency: fact.po.currency,
        po_remaining_amount: toNumber(fact.po.remaining),
        term_slug: fact.term_slug,
        term_number: fact.term_number,
        term_count: fact.term_count,
        due_date: fact.due_date,
        days_to_due: fact.due_date === null ? null : paymentDaysBetween(today, fact.due_date),
        amount: toNumber(fact.amount),
        paid_amount: toNumber(fact.paid_amount),
        remaining_amount: toNumber(remainingOf(fact)),
        remaining_amount_idr: toNumber(remainingIdrOf(fact)),
        status: fact.status,
        flags,
        invoices: termInvoices.map((document) => ({
            slug: document.slug,
            invoice_number: document.invoice_number,
            invoice_date: document.invoice_date === null ? null : dayText(document.invoice_date),
            title: document.title,
        })),
    }));
    return { items, total, page: query.page, take };
};

// ─── Payment history ─────────────────────────────────────────────────────────

interface PaymentRow {
    slug: string;
    paid_on: Date;
    amount: Prisma.Decimal.Value;
    amount_idr: Prisma.Decimal.Value;
    status: "ACTIVE" | "CANCELLED";
    note: string | null;
    cancel_note: string | null;
    created_at: Date;
    po_id: string;
}

/** BR28: the `paid_on` range of one month `YYYY-MM`; empty without a month. */
const paidMonthSql = (month: string | undefined): Prisma.Sql => {
    if (month === undefined) return Prisma.empty;
    const firstDay = `${month}-01`;
    return Prisma.sql`AND paid_on >= ${firstDay}::date AND paid_on < ${firstDay}::date + INTERVAL '1 month'`;
};

/** BR22, BR23, BR28: active and cancelled payments of the filtered PO and paid month, newest paid day first, one page. */
export const listPayments = async (query: PaymentQuery, actor: Actor): Promise<ResponsePurchasePaymentPaymentListDTO> => {
    const categories = scopedCategories(actor, query.category);
    const { skip, take } = GetPagination(query.page, query.take);
    const inPaidMonth = paidMonthSql(query.paid_month);
    return readSnapshot(async (db) => {
        // The listed PO bind as ONE array parameter, never one parameter per PO (bind limit, S22).
        const pos = await loadListedPo(db, query, categories, query.set, false);
        const poIds = pos.map((po) => po.id);
        const rows = await db.$queryRaw<PaymentRow[]>`
            SELECT slug, paid_on, amount, amount_idr, status::text AS status, note, cancel_note, created_at, po_id
            FROM purchase_order_payments
            WHERE po_id = ANY(${poIds}::text[]) ${inPaidMonth}
            ORDER BY paid_on DESC, created_at DESC, slug ASC
            LIMIT ${take} OFFSET ${skip}`;
        const [{ total }] = await db.$queryRaw<[{ total: number }]>`
            SELECT COUNT(*)::int AS total FROM purchase_order_payments WHERE po_id = ANY(${poIds}::text[]) ${inPaidMonth}`;
        const poById = new Map(pos.map((po) => [po.id, po]));
        return {
            items: rows.map((row) => {
                const po = poById.get(row.po_id)!;
                return {
                    slug: row.slug,
                    paid_on: dayText(row.paid_on),
                    po: { slug: po.slug, po_number: po.po_number },
                    supplier: { slug: po.supplier.slug, name: po.supplier.name },
                    category: po.category,
                    currency: po.currency,
                    amount: toNumber(new Prisma.Decimal(row.amount)),
                    amount_idr: toNumber(new Prisma.Decimal(row.amount_idr)),
                    status: row.status,
                    note: row.note,
                    cancel_note: row.cancel_note,
                    created_at: row.created_at,
                };
            }),
            total,
            page: query.page,
            take,
        };
    });
};

// ─── Forecast ────────────────────────────────────────────────────────────────

const monthBeforeCurrent = (): ValidationError =>
    new ValidationError("Validasi gagal", [{ code: "custom", path: ["month"], message: "Bulan tidak boleh sebelum bulan ini" }], 400);

/**
 * BR7, BR8, BR6: unpaid terms of one month in four periods. In the current month a term that is overdue today goes to one
 * row `overdue` and not to its past period. A future month has no overdue row (api.md → GET /forecast). The set filter does
 * not apply: only unpaid terms are read.
 */
export const getForecast = async (query: ForecastQuery, actor: Actor, now: Date = new Date()): Promise<ResponsePurchasePaymentForecastDTO> => {
    const categories = scopedCategories(actor, query.category);
    const today = dayText(jakartaDay(now));
    const currentMonth = today.slice(0, 7);
    const month = query.month ?? currentMonth;
    if (month < currentMonth) throw monthBeforeCurrent();
    const pos = await readSnapshot((db) => loadListedPo(db, query, categories, "all"));
    const unpaid = termFacts(pos, today).filter((fact) => fact.status !== "PAID" && fact.status !== "NOT_SCHEDULED");
    const overdue = month === currentMonth ? unpaid.filter((fact) => fact.status === "OVERDUE") : [];
    const periods = forecastPeriods(month).map((period) => ({
        ...period,
        facts: unpaid.filter((fact) => fact.status !== "OVERDUE" && fact.due_date !== null && fact.due_date >= period.from && fact.due_date <= period.to),
    }));
    return {
        month,
        overdue: month === currentMonth ? termAmountOf(overdue) : null,
        periods: periods.map(({ facts, ...period }) => ({ ...period, ...termAmountOf(facts) })),
        total: termAmountOf([...overdue, ...periods.flatMap((period) => period.facts)]),
    };
};

// ─── Supplier options ────────────────────────────────────────────────────────

/** Suppliers with at least one listed PO of a readable category; the combobox searches on the server (DS-O02). */
export const listSuppliers = async (query: SupplierQuery, actor: Actor): Promise<ResponsePurchasePaymentSupplierListDTO> => {
    const categories = scopedCategories(actor, query.category);
    if (categories.length === 0) return { items: [] };
    const items = await prisma.supplier.findMany({
        where: {
            ...supplierCategoryWhere(categories),
            ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
            purchase_orders: { some: { ...ITEM_PO_ONLY_WHERE, status: { in: [...MUTABLE_ORDERED_PO_STATUSES] }, ...(query.currency && { currency: query.currency }) } },
        },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: query.take,
        select: { slug: true, code: true, name: true },
    });
    return { items };
};
