import { describe, expect, test } from "bun:test";
import {
  QueryPurchasePaymentForecastSchema,
  QueryPurchasePaymentPaymentSchema,
  QueryPurchasePaymentSummarySchema,
  QueryPurchasePaymentSupplierSchema,
  QueryPurchasePaymentTermSchema,
  ResponsePurchasePaymentForecastSchema,
  ResponsePurchasePaymentTermSchema,
} from "./payment.schema.js";

describe("Purchase Payment query schemas", () => {
  test("defaults: set open, page 1, take 50", () => {
    expect(QueryPurchasePaymentSummarySchema.parse({}).set).toBe("open");
    const terms = QueryPurchasePaymentTermSchema.parse({});
    expect(terms).toMatchObject({ set: "open", page: 1, take: 50 });
    expect(QueryPurchasePaymentPaymentSchema.parse({})).toMatchObject({ page: 1, take: 50 });
    expect(QueryPurchasePaymentSupplierSchema.parse({}).take).toBe(20);
  });

  test("every read rejects an unknown param (strict)", () => {
    for (const schema of [QueryPurchasePaymentSummarySchema, QueryPurchasePaymentTermSchema, QueryPurchasePaymentPaymentSchema, QueryPurchasePaymentForecastSchema, QueryPurchasePaymentSupplierSchema]) {
      expect(schema.safeParse({ nope: 1 }).success).toBe(false);
    }
  });

  test("take is 1-100 on pages and 1-50 on suppliers; the list window is capped", () => {
    expect(QueryPurchasePaymentTermSchema.safeParse({ take: "100" }).success).toBe(true);
    expect(QueryPurchasePaymentTermSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryPurchasePaymentTermSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryPurchasePaymentSupplierSchema.safeParse({ take: "51" }).success).toBe(false);
    expect(QueryPurchasePaymentPaymentSchema.safeParse({ page: "201", take: "50" }).success).toBe(false);
  });

  test("terms: status and invoice enums, day format, due_from not after due_to", () => {
    expect(QueryPurchasePaymentTermSchema.safeParse({ status: "OVERDUE", invoice: "missing" }).success).toBe(true);
    expect(QueryPurchasePaymentTermSchema.safeParse({ status: "LATE" }).success).toBe(false);
    expect(QueryPurchasePaymentTermSchema.safeParse({ invoice: "none" }).success).toBe(false);
    expect(QueryPurchasePaymentTermSchema.safeParse({ due_from: "2027-02-30" }).success).toBe(false);
    expect(QueryPurchasePaymentTermSchema.safeParse({ due_from: "2027-01-10", due_to: "2027-01-10" }).success).toBe(true);
    const reversed = QueryPurchasePaymentTermSchema.safeParse({ due_from: "2027-01-11", due_to: "2027-01-10" });
    expect(reversed.success).toBe(false);
    expect(reversed.error?.issues[0]?.path).toEqual(["due_from"]);
  });

  test("forecast: month is YYYY-MM and has no set param", () => {
    expect(QueryPurchasePaymentForecastSchema.safeParse({ month: "2027-01" }).success).toBe(true);
    expect(QueryPurchasePaymentForecastSchema.safeParse({ month: "2027-13" }).success).toBe(false);
    expect(QueryPurchasePaymentForecastSchema.safeParse({ month: "2027-1" }).success).toBe(false);
    expect(QueryPurchasePaymentForecastSchema.safeParse({ set: "open" }).success).toBe(false);
  });

  test("month filters: due_month on summary and terms, paid_month on payments, each optional and YYYY-MM (BR25, BR28)", () => {
    expect(QueryPurchasePaymentSummarySchema.parse({ due_month: "2026-11" }).due_month).toBe("2026-11");
    expect(QueryPurchasePaymentTermSchema.parse({ due_month: "2026-11", invoice: "all" }).due_month).toBe("2026-11");
    expect(QueryPurchasePaymentPaymentSchema.parse({ paid_month: "2026-12" }).paid_month).toBe("2026-12");
    expect(QueryPurchasePaymentSummarySchema.parse({}).due_month).toBeUndefined();
    for (const month of ["2000-01", "2100-12"]) {
      expect(QueryPurchasePaymentSummarySchema.safeParse({ due_month: month }).success).toBe(true);
    }
    for (const month of ["2026-13", "2026-1", "1999-12", "2101-01", "0000-01", ""]) {
      expect(QueryPurchasePaymentSummarySchema.safeParse({ due_month: month }).success).toBe(false);
      expect(QueryPurchasePaymentTermSchema.safeParse({ due_month: month }).success).toBe(false);
      expect(QueryPurchasePaymentPaymentSchema.safeParse({ paid_month: month }).success).toBe(false);
    }
  });

  test("each read rejects a month filter that it does not use (strict)", () => {
    expect(QueryPurchasePaymentSummarySchema.safeParse({ paid_month: "2026-11" }).success).toBe(false);
    expect(QueryPurchasePaymentTermSchema.safeParse({ paid_month: "2026-11" }).success).toBe(false);
    expect(QueryPurchasePaymentPaymentSchema.safeParse({ due_month: "2026-11" }).success).toBe(false);
    for (const schema of [QueryPurchasePaymentForecastSchema, QueryPurchasePaymentSupplierSchema]) {
      expect(schema.safeParse({ due_month: "2026-11" }).success).toBe(false);
      expect(schema.safeParse({ paid_month: "2026-11" }).success).toBe(false);
    }
  });

  test("search is trimmed and at most 100 characters; category and currency are enums", () => {
    expect(QueryPurchasePaymentSummarySchema.parse({ search: "  abc  " }).search).toBe("abc");
    expect(QueryPurchasePaymentSummarySchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
    expect(QueryPurchasePaymentSummarySchema.safeParse({ category: "OTHER" }).success).toBe(false);
    expect(QueryPurchasePaymentSummarySchema.safeParse({ currency: "XXX" }).success).toBe(false);
  });
});

describe("Purchase Payment response schemas", () => {
  const term = {
    po: { slug: "po-1", po_number: "PO-000001" },
    supplier: { slug: "s-1", name: "Supplier" },
    category: "LOCAL",
    currency: "IDR",
    po_remaining_amount: 40,
    term_slug: null,
    term_number: null,
    term_count: 0,
    due_date: null,
    days_to_due: null,
    amount: 100,
    paid_amount: 60,
    remaining_amount: 40,
    remaining_amount_idr: 40,
    status: "NOT_SCHEDULED",
    flags: { partially_paid: false, missing_invoice: false },
    invoices: [],
  };

  test("a term row accepts later additive fields (H06) and rejects an unknown status", () => {
    expect(ResponsePurchasePaymentTermSchema.safeParse({ ...term, later_field: 1 }).success).toBe(true);
    expect(ResponsePurchasePaymentTermSchema.safeParse({ ...term, status: "LATE" }).success).toBe(false);
  });

  test("forecast has exactly four periods and a null overdue outside the current month (D3)", () => {
    const amount = { term_count: 0, lines: [], amount_idr: 0 };
    const period = (n: number) => ({ ...amount, start_day: n, end_day: n + 6, from: "2027-02-01", to: "2027-02-07" });
    const ok = { month: "2027-02", overdue: null, periods: [1, 8, 15, 22].map(period), total: amount };
    expect(ResponsePurchasePaymentForecastSchema.safeParse(ok).success).toBe(true);
    expect(ResponsePurchasePaymentForecastSchema.safeParse({ ...ok, periods: ok.periods.slice(0, 3) }).success).toBe(false);
  });
});
