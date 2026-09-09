import { describe, expect, test } from "bun:test";

const migrationPath = new URL(
  "../../../../prisma/migrations/20260907090000_harden_purchase_database/migration.sql",
  import.meta.url,
);

describe("Purchase database hardening migration", () => {
  test("enforces strict financial and receipt ownership invariants", async () => {
    const migration = await Bun.file(migrationPath).text();

    expect(migration).toContain('"purchase_orders_exchange_rate_check"');
    expect(migration).toContain('"purchase_order_charges_contract_check"');
    expect(migration).toContain('"purchase_order_payment_terms_contract_check"');
    expect(migration).toContain('"purchase_receipt_items_receipt_po_id_fkey"');
    expect(migration).toContain('"purchase_receipt_items_po_item_po_id_fkey"');
  });

  test("adds trigram search indexes and removes redundant indexes", async () => {
    const migration = await Bun.file(migrationPath).text();

    expect(migration).toContain('"purchase_orders_po_number_trgm_idx"');
    expect(migration).toContain('"raw_materials_name_trgm_idx"');
    expect(migration).toContain('"purchase_order_items_rm_id_idx"');
    expect(migration).toContain('DROP INDEX');
  });
});
