import { describe, expect, test } from "bun:test";
import { RequestPurchaseOrderAmendSchema } from "./amend.schema.js";

const base = { expected_version: 3, reason: "Supplier revisi harga" };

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
  const result = RequestPurchaseOrderAmendSchema.safeParse({ expected_version: 1, reason: "x", charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: 11 }] });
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

  test("accepts a request with only po_number", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number: "PO-202610-000050" }).success).toBe(true);
  });

  test("accepts po_date and po_number together", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-10-15", po_number: "PO-202610-000050" }).success).toBe(true);
  });

  test("rejects a manual number in the wrong format", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number: "PO-2026-10-50" });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]).toMatchObject({ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" });
  });

  test("AC11: rejects a four-digit manual number", () => {
    const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number: "PO-202611-0200" });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]).toMatchObject({ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" });
  });

  test("AC12: rejects an all-zero and a seven-digit sequence", () => {
    for (const po_number of ["PO-202611-000000", "PO-202611-1000000"]) {
      const parsed = RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_number });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]).toMatchObject({ path: ["po_number"], message: "Format nomor PO: PO-YYYYMM-NNNNNN" });
    }
  });

  test("rejects an invalid po_date", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-02-31" }).success).toBe(false);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: null }).success).toBe(false);
  });

  test("still requires one change when po_date and po_number are absent", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse(base).error?.issues[0]?.message).toBe("Minimal satu perubahan wajib diisi");
  });
});

// po-number-format T4 (additive, L212): po_number stays until T16 removes it (L246).
describe("po_number_change and idempotency_key (T4: BR12, BR13, BR17, AC29, AC30)", () => {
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

  test("idempotency_key is an optional UUID and is not a change by itself", () => {
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-11-27" }).success).toBe(true);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, po_date: "2026-11-27", idempotency_key: "not-a-uuid" }).error?.issues)
      .toEqual([expect.objectContaining({ path: ["idempotency_key"] })]);
    expect(RequestPurchaseOrderAmendSchema.safeParse({ ...base, idempotency_key: key }).error?.issues[0]?.message)
      .toBe("Minimal satu perubahan wajib diisi");
  });
});
