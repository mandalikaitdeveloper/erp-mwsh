import { describe, expect, test } from "bun:test";
import {
  PURCHASE_ORDER_ERROR_CODE,
  PurchaseOrderChargeBreakdownSchema,
  PurchaseOrderChargeInputSchema,
  PurchaseOrderChargeResponseSchema,
  ResponsePurchaseOrderSchema,
} from "./po.schema.js";

// docs/modules/purchase/po-discount/ (README BR2, BR7, H06, AB1, AC25, AC31; api.md).
const listItem = {
  slug: "po-202611-0001", po_number: "PO-202611-0001",
  supplier: { slug: "supplier-idr", code: "SUP-001", name: "Supplier IDR" },
  category: "LOCAL", source: "MANUAL", status: "ORDERED", currency: "IDR",
  exchange_rate: 1, exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: true, version: 3,
  po_date: "2026-11-11T00:00:00.000Z", expected_delivery_date: null, notes: null,
  total_amount: 900_000, total_amount_idr: 900_000, subtotal_amount: 1_000_000, subtotal_amount_idr: 1_000_000,
  supplier_payable_amount: 900_000, supplier_payable_amount_idr: 900_000, payment_status: "UNPAID",
  ordered_by: "buyer@test.local", ordered_at: "2026-11-11T09:00:00.000Z", cancelled_by: null, cancelled_at: null,
  created_by: "buyer@test.local", updated_by: "buyer@test.local",
  created_at: "2026-11-11T08:00:00.000Z", updated_at: "2026-11-11T09:00:00.000Z",
  item_count: 1, ordered_qty: 10, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 10,
  no_additional_charges: false, vat_exempt: false, published_without_approval: false,
  completeness_missing: null, item_extras: null, amend_choice_changes: null,
};

const pair = (amount: number) => ({ amount, amount_idr: amount });
const charge = (treatment: string, amount: number) => ({
  slug: `poc-${treatment.toLowerCase()}`, label: treatment === "DISCOUNT" ? "Diskon" : "Ongkir", charge_type: "FIXED",
  percent_value: null, amount, amount_idr: amount,
  category: { slug: treatment.toLowerCase(), name: treatment }, treatment, billed_by: "SUPPLIER",
});
const breakdown = (landedCost: number) => ({
  third_party: pair(0), landed_cost: pair(landedCost), input_vat: pair(0), prepaid_tax: pair(0), period_expense: pair(0),
});

// A PO without a discount row: the server sends no charge_discount and no DISCOUNT value.
const detailWithoutDiscount = {
  ...listItem,
  total_amount: 1_050_000, total_amount_idr: 1_050_000, supplier_payable_amount: 1_050_000, supplier_payable_amount_idr: 1_050_000,
  charges: [charge("LANDED_COST", 50_000)],
  charge_breakdown: breakdown(1_050_000),
  payment_terms: [],
};

// A PO with a discount row of 100,000 on goods of 1,000,000 (AC1).
const detailWithDiscount = {
  ...listItem,
  charges: [charge("DISCOUNT", 100_000)],
  charge_breakdown: breakdown(900_000),
  charge_discount: pair(100_000),
  payment_terms: [],
};

const issuePaths = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }): string[] =>
  result.success ? [] : (result.error?.issues ?? []).map((issue) => issue.path.map(String).join("."));

describe("po-discount: a discount charge is sent with a positive value (BR2, AB1)", () => {
  const discount = { label: "Diskon", charge_type: "FIXED" as const, fixed_amount: 100_000, category_slug: "diskon" };

  test("accepts a FIXED and a PERCENT discount charge as a normal charge", () => {
    expect(PurchaseOrderChargeInputSchema.safeParse(discount).success).toBe(true);
    expect(PurchaseOrderChargeInputSchema.safeParse({ label: "Diskon", charge_type: "PERCENT", percent_value: 10, category_slug: "diskon" }).success).toBe(true);
  });

  test("refuses a negative or zero fixed_amount", () => {
    expect(issuePaths(PurchaseOrderChargeInputSchema.safeParse({ ...discount, fixed_amount: -100_000 }))).toContain("fixed_amount");
    expect(issuePaths(PurchaseOrderChargeInputSchema.safeParse({ ...discount, fixed_amount: 0 }))).toEqual(["fixed_amount"]);
  });

  test("refuses a negative, zero, or above-100 percent_value", () => {
    const percent = { label: "Diskon", charge_type: "PERCENT", category_slug: "diskon" };
    for (const percent_value of [-10, 0, 100.01]) {
      expect(issuePaths(PurchaseOrderChargeInputSchema.safeParse({ ...percent, percent_value }))).toEqual(["percent_value"]);
    }
  });

  test("drops a client treatment, billed_by, or amount inside a charge (AB2 schema part)", () => {
    const parsed = PurchaseOrderChargeInputSchema.parse({ ...discount, treatment: "LANDED_COST", billed_by: "THIRD_PARTY", amount: -1 });
    expect(parsed).toEqual(discount);
  });
});

describe("po-discount: PO response (BR7, H06)", () => {
  test("a charge row carries the treatment DISCOUNT with a positive amount", () => {
    expect(PurchaseOrderChargeResponseSchema.parse(charge("DISCOUNT", 100_000)).treatment).toBe("DISCOUNT");
  });

  test("charge_discount is an optional PO-level amount pair", () => {
    expect(ResponsePurchaseOrderSchema.parse(detailWithDiscount).charge_discount).toEqual(pair(100_000));
    expect("charge_discount" in ResponsePurchaseOrderSchema.parse(detailWithoutDiscount)).toBe(false);
    expect(ResponsePurchaseOrderSchema.safeParse(listItem).success).toBe(true);
  });

  test("charge_discount refuses a negative amount and an unknown key", () => {
    expect(issuePaths(ResponsePurchaseOrderSchema.safeParse({ ...detailWithDiscount, charge_discount: { amount: -1, amount_idr: 0 } })))
      .toEqual(["charge_discount.amount"]);
    expect(issuePaths(ResponsePurchaseOrderSchema.safeParse({ ...detailWithDiscount, charge_discount: { ...pair(1), currency: "IDR" } })))
      .toEqual(["charge_discount"]);
  });

  test("charge_breakdown keeps its five keys (L034)", () => {
    expect(PurchaseOrderChargeBreakdownSchema.keyof().options).toEqual(["third_party", "landed_cost", "input_vat", "prepaid_tax", "period_expense"]);
    expect(issuePaths(PurchaseOrderChargeBreakdownSchema.safeParse({ ...breakdown(900_000), discount: pair(100_000) }))).toEqual([""]);
  });
});

describe("po-discount: compatibility with the pre-discount schema (AC25, AC31)", () => {
  // AC25 parse case (list item and detail without a discount pass the frozen pre-discount schema):
  // Retired by S4-1 BR18/H06: PO responses drop the rm object; the web reloads after deploy (flow.md Rollout)
  // Frozen pre-discount schema refuses DISCOUNT (charges.0.treatment):
  // Retired by S4-1 BR18/H06: PO responses drop the rm object; the web reloads after deploy (flow.md Rollout)
  // AC31 parse case (a detail with a discount passes the discount-enum frozen schema):
  // Retired by S4-1 BR18/H06: PO responses drop the rm object; the web reloads after deploy (flow.md Rollout)

  test("the two frozen copies differ only by the header and the charge treatment enum", async () => {
    const body = async (file: string): Promise<string[]> => {
      const lines = (await Bun.file(new URL(`./compat-pre-discount/${file}`, import.meta.url)).text()).split("\n");
      return lines.slice(lines.findIndex((line) => !line.startsWith("//")));
    };
    const preDiscount = await body("po.schema.frozen.ts");
    const discountEnum = await body("po.schema.discount-enum.frozen.ts");

    const changed = preDiscount.flatMap((line, index) => (line === discountEnum[index] ? [] : [[line, discountEnum[index]]]));
    expect(preDiscount.length).toBe(discountEnum.length);
    expect(changed).toEqual([[
      `const PurchaseChargeTreatmentEnumSchema = z.enum(["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE"]);`,
      `const PurchaseChargeTreatmentEnumSchema = z.enum(["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE", "DISCOUNT"]);`,
    ]]);
  });
});

describe("po-discount: error codes (api.md)", () => {
  test("adds PO_DISCOUNT_EXCEEDS_SUBTOTAL to the PO lifecycle codes", () => {
    expect(PURCHASE_ORDER_ERROR_CODE).toEqual({
      PO_INCOMPLETE: "PO_INCOMPLETE",
      PO_CHARGE_CHOICE_CONFLICT: "PO_CHARGE_CHOICE_CONFLICT",
      IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
      PURCHASE_ORDER_INVALID_STATUS: "PURCHASE_ORDER_INVALID_STATUS",
      PO_DISCOUNT_EXCEEDS_SUBTOTAL: "PO_DISCOUNT_EXCEEDS_SUBTOTAL",
      WORK_ORDER_ALLOCATION_OVERFLOW: "WORK_ORDER_ALLOCATION_OVERFLOW",
      // po-number-format (T4, L148): the number codes of approve, submit, and the change action.
      PURCHASE_ORDER_NUMBER_TAKEN: "PURCHASE_ORDER_NUMBER_TAKEN",
      PURCHASE_ORDER_NUMBER_EXHAUSTED: "PURCHASE_ORDER_NUMBER_EXHAUSTED",
      PURCHASE_FRAGRANCE_PREFIX_NOT_SET: "PURCHASE_FRAGRANCE_PREFIX_NOT_SET",
      // PU2 (T6, L148): 422 with `details.blockers` for the supplier change, merge, and split.
      PO_ACTION_BLOCKED: "PO_ACTION_BLOCKED",
      // PU3 (T6, L148): transaction-control api.md → Error cases.
      SIGNED_DOCUMENT_REQUIRED: "SIGNED_DOCUMENT_REQUIRED",
      SIGNED_DOCUMENT_INVALID: "SIGNED_DOCUMENT_INVALID",
      SIGNED_DOCUMENT_NOT_EXPECTED: "SIGNED_DOCUMENT_NOT_EXPECTED",
      PO_REVISION_PENDING: "PO_REVISION_PENDING",
      PO_REVISION_NOT_PENDING: "PO_REVISION_NOT_PENDING",
      PO_REVISION_GUARD_FAILED: "PO_REVISION_GUARD_FAILED",
      WORK_ORDER_RETURN_INVALID_STATUS: "WORK_ORDER_RETURN_INVALID_STATUS",
      PO_SPLIT_QTY_EXCEEDED: "PO_SPLIT_QTY_EXCEEDED",
      PO_REVISION_LIMIT: "PO_REVISION_LIMIT",
      PO_SPLIT_LETTER_LIMIT: "PO_SPLIT_LETTER_LIMIT",
      PO_SPLIT_NUMBER_LOCKED: "PO_SPLIT_NUMBER_LOCKED",
    });
  });
});
