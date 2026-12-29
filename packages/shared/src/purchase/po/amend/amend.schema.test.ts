import { describe, expect, test } from "bun:test";
import {
  PURCHASE_SPLIT_CHARGE_MODE,
  PURCHASE_SPLIT_TERMS_B_MODE,
  RequestPurchaseOrderAmendBaseSchema,
  RequestPurchaseOrderAmendSchema,
} from "./amend.schema.js";

// po-number-format T16 (BR17): every amend sends one idempotency key.
const base = { expected_version: 3, reason: "Supplier revisi harga", idempotency_key: "4c1e0b3a-9d2f-4a7b-8e6c-5f0a1b2c3d4e" };

describe("RequestPurchaseOrderAmendSchema", () => {
  test("accepts an ETA-only amend", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: "2026-11-02" }).success).toBe(true);
  });

  test("accepts price, charges and nominal terms together", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({
      ...base,
      items: [{ item_slug: "poi-1", unit_price: 12.5, sync_master_price: true }],
      charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, category_slug: "legacy-other" }],
      payment_terms: [{ slug: "pot-1", amount: 500, due_date: "2026-10-20" }, { amount: 1060, due_date: "2026-12-15" }],
    });
    expect(parsed.success).toBe(true);
  });

  test("requires at least one amendable section", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse(base);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Minimal satu perubahan wajib diisi");
  });

  // Hotfix 2026-11-04: ordered_qty is now an amend field; other line fields stay unknown.
  test("rejects unknown fields such as notes, supplier, and a line manual_qty", () => {
    for (const extra of [{ notes: "x" }, { supplier_slug: "s" }]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: null, ...extra }).success).toBe(false);
    }
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-1", unit_price: 1, manual_qty: 5 }] }).success).toBe(false);
  });

  test("rejects an empty items array", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });

  test("rejects duplicate item slugs and duplicate term slugs", () => {
    const items = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: 1 }, { item_slug: "a", unit_price: 2 }] });
    expect(items.error?.issues[0]).toMatchObject({ path: ["items", 1, "item_slug"], message: "Item PO tidak boleh duplikat" });
    const terms = RequestPurchaseOrderAmendSchema.safeParse({ ...base, payment_terms: [{ slug: "t", amount: 1, due_date: "2026-10-01" }, { slug: "t", amount: 1, due_date: "2026-10-02" }] });
    expect(terms.error?.issues[0]).toMatchObject({ path: ["payment_terms", 1, "slug"], message: "Identitas termin pembayaran tidak boleh duplikat" });
  });

  test("item unit_price allows 4 decimals while the term amount stays at 2", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: 0.0035 }] }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: 0.00001 }] }).success).toBe(false);
  });

  test("term amount must be positive with at most 2 decimals", () => {
    for (const amount of [0, -1, 1.234]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, payment_terms: [{ amount, due_date: "2026-10-01" }] }).success).toBe(false);
    }
  });

  test("currency requires expected_exchange_rate_history_id to be present (null allowed)", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, currency: "USD" }).error?.issues[0]).toMatchObject({ path: ["expected_exchange_rate_history_id"] });
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, currency: "IDR", expected_exchange_rate_history_id: null }).success).toBe(true);
  });

  test("accepts a rate-only amend and checks the rate bounds", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, exchange_rate: 15800.5 }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, exchange_rate: 0 }).success).toBe(false);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, exchange_rate: 1.0000001 }).success).toBe(false);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, exchange_rate: "15800" }).success).toBe(false);
  });

  test("currency with a negotiated rate needs no master snapshot id", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, currency: "USD", exchange_rate: 15800 }).success).toBe(true);
  });

  test("does not coerce numeric strings", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "a", unit_price: "12" }] }).success).toBe(false);
  });
});

test("rejects amend charges without category_slug", () => {
  const result = RequestPurchaseOrderAmendSchema.safeParse({ ...base, charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }] });
  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.path).toEqual(["charges", 0, "category_slug"]);
});

describe("wo-single-approval: amend flags (BR14, AC33 schema part)", () => {
  test("accepts a flag-only change as a change", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, no_additional_charges: true }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, vat_exempt: false }).success).toBe(true);
  });

  test("omitted flags stay undefined (no schema default)", () => {
    const parsed = RequestPurchaseOrderAmendSchema.parse({ ...base, expected_delivery_date: "2026-11-02" });
    expect("no_additional_charges" in parsed).toBe(false);
    expect("vat_exempt" in parsed).toBe(false);
  });

  test("rejects a non-boolean flag", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, vat_exempt: "true" }).success).toBe(false);
  });
});

// Hotfix 2026-11-04: an open PO line can change its ordered quantity.
describe("amend ordered_qty", () => {
  test("accepts a quantity-only line", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a", ordered_qty: 12 }] }).success).toBe(true);
  });

  test("accepts quantity and price together", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a", ordered_qty: 12, unit_price: 900 }] }).success).toBe(true);
  });

  test("rejects a line with neither price nor quantity", () => {
    const result = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a" }] });
    expect(result.error?.issues[0]?.message).toBe("Harga atau qty baru wajib diisi");
  });

  test("rejects sync_master_price without a price", () => {
    const result = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a", ordered_qty: 12, sync_master_price: true }] });
    expect(result.error?.issues[0]?.path).toEqual(["items", 0, "sync_master_price"]);
  });

  test("rejects a zero or negative quantity", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a", ordered_qty: 0 }] }).success).toBe(false);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-a", ordered_qty: -1 }] }).success).toBe(false);
  });
});

const messagesAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string): string[] =>
  result.success ? [] : (result.error?.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message) ?? []);

describe("Catatan wording (BR4)", () => {
  test("an empty reason (AC3) and a whitespace reason say Catatan amend wajib diisi", () => {
    expect(messagesAt(RequestPurchaseOrderAmendSchema.safeParse({ ...base, reason: "" }), "reason")).toEqual(["Catatan amend wajib diisi"]);
    expect(messagesAt(RequestPurchaseOrderAmendSchema.safeParse({ ...base, reason: "  " }), "reason")).toEqual(["Catatan amend wajib diisi"]);
  });
});

describe("PO date and PO number amend fields (T4: BR2, BR3, BR10, BR14)", () => {
  test("accepts a request with only po_date", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-10-15" });

    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error("Expected po_date to parse");
    expect(parsed.data.po_date).toEqual(new Date("2026-10-15"));
  });

  // po-number-format T16 (AC29, S10): the server builds the number; a root po_number is an unknown field.
  test("AC29: refuses a root po_number, alone or with po_date or po_number_change", () => {
    const rootIssue = expect.objectContaining({ code: "unrecognized_keys", keys: ["po_number"], path: [] });

    // Alone, the request also has no change.
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number: "PO-202610-000050" }).error?.issues)
      .toEqual([rootIssue, expect.objectContaining({ path: [], message: "Minimal satu perubahan wajib diisi" })]);
    for (const extra of [{ po_date: "2026-10-15" }, { po_number_change: { mode: "AUTOMATIC" } }]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number: "PO-202610-000050", ...extra });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([rootIssue]);
    }
  });

  test("rejects an invalid po_date", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-02-31" }).success).toBe(false);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: null }).success).toBe(false);
  });

  test("still requires one change when po_date is absent", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse(base).error?.issues[0]?.message).toBe("Minimal satu perubahan wajib diisi");
  });
});

// po-number-format T4 added both fields (L212); T16 made the key required (L121, L246).
describe("po_number_change and idempotency_key (T4, T16: BR12, BR13, BR17, AC29, AC30)", () => {
  const key = "7b3f2a4e-1c5d-4e8f-9a0b-2c3d4e5f6a7b";

  test("counts po_number_change as a change", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number_change: { mode: "AUTOMATIC" } }).success).toBe(true);
  });

  test("accepts a manual sequence with a new PO date and an idempotency key", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({
      ...base,
      po_date: "2026-11-27",
      po_number_change: { mode: "MANUAL", sequence: "030" },
      idempotency_key: key,
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error("Expected the amend to parse");
    expect(parsed.data.po_number_change).toEqual({ mode: "MANUAL", sequence: "030" });
    expect(parsed.data.idempotency_key).toBe(key);
  });

  test("AC29: refuses a MANUAL sequence 000 or 0050 on po_number_change.sequence", () => {
    for (const sequence of ["000", "0050"]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number_change: { mode: "MANUAL", sequence } });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([
        expect.objectContaining({ path: ["po_number_change", "sequence"], message: "Urutan nomor PO: 3 digit, 001–999" }),
      ]);
    }
  });

  test("AC30: refuses an extra field in mode AUTOMATIC or MANUAL on po_number_change", () => {
    for (const po_number_change of [
      { mode: "AUTOMATIC", prefix: "POL" },
      { mode: "AUTOMATIC", po_number: "POL20261126001" },
      { mode: "MANUAL", sequence: "030", prefix: "POL" },
      { mode: "MANUAL", sequence: "030", po_number: "POL20261126030" },
    ]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number_change });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([expect.objectContaining({ code: "unrecognized_keys", path: ["po_number_change"] })]);
    }
  });

  test("refuses an unknown mode under po_number_change", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number_change: { mode: "NEXT" } });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues).toEqual([expect.objectContaining({ code: "invalid_union", path: ["po_number_change", "mode"] })]);
  });

  test("T16: refuses a request without idempotency_key on idempotency_key", () => {
    const { idempotency_key: _key, ...withoutKey } = base;
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...withoutKey, po_date: "2026-11-27" });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues).toEqual([expect.objectContaining({ path: ["idempotency_key"] })]);
  });

  test("idempotency_key is a UUID and is not a change by itself", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-11-27" }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-11-27", idempotency_key: "not-a-uuid" }).error?.issues)
      .toEqual([expect.objectContaining({ path: ["idempotency_key"] })]);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, idempotency_key: key }).error?.issues[0]?.message)
      .toBe("Minimal satu perubahan wajib diisi");
  });
});

// S4-1 BR24, AC27: a line may change its unit while it has no shipment or receipt (the service checks that).
// A unit change sends the quantity and the price in the new unit, so the line total keeps one meaning.
describe("S4-1: amend line unit (BR6, BR24, AC27)", () => {
  test("accepts a unit change with the quantity and the price in the new unit", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({
      ...base, items: [{ item_slug: "poi-1", unit_id: 1, ordered_qty: 1_500, unit_price: 200 }],
    }).success).toBe(true);
  });

  test("refuses a unit change without the quantity or the price", () => {
    for (const line of [
      { item_slug: "poi-1", unit_id: 1 },
      { item_slug: "poi-1", unit_id: 1, ordered_qty: 1_500 },
      { item_slug: "poi-1", unit_id: 1, unit_price: 200 },
    ]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [line] });
      expect(parsed.success).toBe(false);
    }
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, items: [{ item_slug: "poi-1", unit_id: 1, ordered_qty: 1_500 }] });
    expect(parsed.error?.issues.map((issue) => issue.message)).toContain("Qty dan harga wajib diisi saat satuan diganti");
  });

  test("refuses a unit_id that is not a positive whole number", () => {
    for (const unit_id of [0, -1, 1.5, "1"]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({
        ...base, items: [{ item_slug: "poi-1", unit_id, ordered_qty: 1, unit_price: 1 }],
      }).success).toBe(false);
    }
  });
});

// PU3 (transaction-control api.md → Revision classification, BR24, BR28): the split fields of the amend.
describe("RequestPurchaseOrderAmendSchema: split_lines, split_charges, terms_b (PU3)", () => {
  const split = { ...base, split_lines: [{ item_slug: "poi-1", quantity: 40 }] };

  test("accepts a split with only split_lines (charges and terms take their defaults at the server)", () => {
    const parsed = RequestPurchaseOrderAmendSchema.parse(split);
    expect(parsed.split_lines).toEqual([{ item_slug: "poi-1", quantity: 40 }]);
    expect(parsed.split_charges).toBeUndefined();
    expect(parsed.terms_b).toBeUndefined();
  });

  test("accepts split_charges with each mode and terms_b COPY_PATTERN or MANUAL", () => {
    for (const mode of ["KEEP_ON_A", "MOVE_TO_B", "DIVIDE"]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, split_charges: [{ charge_slug: "chg-1", mode }] }).success).toBe(true);
    }
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, split_charges: [] }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, terms_b: { mode: "COPY_PATTERN" } }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({
      ...split, terms_b: { mode: "MANUAL", payment_terms: [{ amount: 500, due_date: "2027-02-01" }, { amount: 500, due_date: "2027-03-01" }] },
    }).success).toBe(true);
  });

  test("refuses an empty split_lines, a duplicate item, more than 100 rows, and a quantity of 0 or over two decimals", () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({ item_slug: `poi-${index}`, quantity: 1 }));
    for (const split_lines of [
      [], [{ item_slug: "poi-1", quantity: 1 }, { item_slug: "poi-1", quantity: 2 }], rows,
      [{ item_slug: "poi-1", quantity: 0 }], [{ item_slug: "poi-1", quantity: 1.005 }], [{ item_slug: "poi-1", quantity: 1, extra: 1 }],
    ]) expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, split_lines }).success).toBe(false);
  });

  test("refuses a bad charge mode, a duplicate charge slug, and more than 20 split_charges", () => {
    const many = Array.from({ length: 21 }, (_, index) => ({ charge_slug: `chg-${index}`, mode: "KEEP_ON_A" }));
    for (const split_charges of [
      [{ charge_slug: "chg-1", mode: "SPLIT" }],
      [{ charge_slug: "chg-1", mode: "KEEP_ON_A" }, { charge_slug: "chg-1", mode: "MOVE_TO_B" }],
      many,
      [{ charge_slug: "", mode: "KEEP_ON_A" }],
    ]) expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, split_charges }).success).toBe(false);
  });

  test("refuses terms_b with a bad mode, MANUAL without terms, COPY_PATTERN with terms, or more than 20 terms", () => {
    const term = { amount: 100, due_date: "2027-02-01" };
    for (const terms_b of [
      { mode: "OTHER" },
      { mode: "MANUAL" },
      { mode: "MANUAL", payment_terms: [] },
      { mode: "MANUAL", payment_terms: Array.from({ length: 21 }, () => term) },
      { mode: "MANUAL", payment_terms: [{ slug: "pot-1", ...term }] },
      { mode: "COPY_PATTERN", payment_terms: [term] },
    ]) expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, terms_b }).success).toBe(false);
  });

  test("split_charges and terms_b come only with split_lines (400)", () => {
    const withCharges = RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: "2027-02-01", split_charges: [{ charge_slug: "chg-1", mode: "MOVE_TO_B" }] });
    expect(withCharges.success).toBe(false);
    expect(withCharges.error?.issues[0]?.path).toEqual(["split_charges"]);
    const withTerms = RequestPurchaseOrderAmendSchema.safeParse({ ...base, expected_delivery_date: "2027-02-01", terms_b: { mode: "COPY_PATTERN" } });
    expect(withTerms.success).toBe(false);
    expect(withTerms.error?.issues[0]?.path).toEqual(["terms_b"]);
  });

  test("split_lines excludes every change field; the issue sits on split_lines (ui.md U8)", () => {
    for (const extra of [
      { expected_delivery_date: "2027-02-01" }, { expected_delivery_date: null }, { po_date: "2027-01-05" }, { currency: "IDR", exchange_rate: 1 },
      { exchange_rate: 1 }, { items: [{ item_slug: "poi-1", unit_price: 5 }] }, { charges: [] }, { payment_terms: [{ amount: 1, due_date: "2027-02-01" }] },
      { no_additional_charges: true }, { vat_exempt: false }, { po_number_change: { mode: "AUTOMATIC" } },
    ]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...split, ...extra });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues.some((issue) => issue.path[0] === "split_lines")).toBe(true);
    }
  });

  test("the split request keeps reason, expected_version, and idempotency_key required", () => {
    for (const missing of ["reason", "expected_version", "idempotency_key"]) {
      expect(RequestPurchaseOrderAmendSchema.safeParse({ ...split, [missing]: undefined }).success).toBe(false);
    }
  });

  test("the unrefined base is exported beside the refined schema (L397)", () => {
    expect(RequestPurchaseOrderAmendBaseSchema.shape.split_lines).toBeDefined();
    expect(RequestPurchaseOrderAmendBaseSchema.shape.terms_b).toBeDefined();
    // The base has no mix refinement: a derived schema can re-state its own.
    expect(RequestPurchaseOrderAmendBaseSchema.safeParse({ ...split, vat_exempt: true }).success).toBe(true);
    expect(RequestPurchaseOrderAmendBaseSchema.pick({ expected_version: true, split_lines: true }).safeParse({ expected_version: 1, split_lines: split.split_lines }).success).toBe(true);
  });

  test("the wire enums of the split", () => {
    expect([...PURCHASE_SPLIT_CHARGE_MODE]).toEqual(["KEEP_ON_A", "MOVE_TO_B", "DIVIDE"]);
    expect([...PURCHASE_SPLIT_TERMS_B_MODE]).toEqual(["COPY_PATTERN", "MANUAL"]);
  });
});
