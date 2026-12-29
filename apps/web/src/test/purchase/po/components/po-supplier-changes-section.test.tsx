/** @vitest-environment jsdom */
// PU2 T52 (draft-flexibility): the detail section "Perubahan Supplier" (BR21, AC31, AB7).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatWib } from "@/lib/utils";
import { formatUnitPrice } from "@/lib/utils/currency";

import { PoSupplierChangesSection } from "@/features/purchase/po/components/po-supplier-changes-section";

type Change = NonNullable<ResponsePurchaseOrderDTO["supplier_changes"]>[number];

const CREATED_AT = new Date("2026-12-28T03:15:00.000Z");

const change = (over: Partial<Change> = {}): Change => ({
    created_at: CREATED_AT,
    actor: "budi@example.test",
    actor_name: "Budi",
    from_supplier: { slug: "heliconia", name: "HELICONIA" },
    to_supplier: { slug: "sinar", name: "SINAR" },
    note: "Harga lebih murah",
    moved_from: null,
    moved_to: null,
    currency_before: "IDR",
    currency_after: "IDR",
    lines: [{ line_slug: "poi-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: 1400 }],
    ...over,
});

afterEach(cleanup);

describe("PoSupplierChangesSection (AC31)", () => {
    it("shows the suppliers, the line prices before and after, the note, the actor, and the time", () => {
        render(<PoSupplierChangesSection changes={[change()]} />);

        expect(screen.getByRole("heading", { name: "Perubahan Supplier" })).toBeTruthy();
        expect(screen.getByText("HELICONIA → SINAR")).toBeTruthy();
        expect(screen.getByText("Botol 30 ml Rp1.500 → Rp1.400")).toBeTruthy();
        expect(screen.getByText("Harga lebih murah")).toBeTruthy();
        expect(screen.getByText(/Budi/)).toBeTruthy();
        expect(screen.getByText(new RegExp(formatWib(CREATED_AT).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))).toBeTruthy();
    });

    it("AC31: formats each price with the currency of its side when the change moved the currency", () => {
        render(<PoSupplierChangesSection changes={[change({ currency_before: "IDR", currency_after: "USD", lines: [{ line_slug: "poi-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: 2 }] })]}  />);

        expect(screen.getByText(`Botol 30 ml ${formatUnitPrice(1500, "IDR")} → ${formatUnitPrice(2, "USD")}`)).toBeTruthy();
    });

    it("falls back to the actor email when the account name is not known", () => {
        render(<PoSupplierChangesSection changes={[change({ actor_name: null })]} />);

        expect(screen.getByText(/budi@example\.test/)).toBeTruthy();
    });

    it("shows 'Belum ada harga' for an empty price after the change", () => {
        render(<PoSupplierChangesSection changes={[change({ lines: [{ line_slug: "poi-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: null }] })]} />);

        expect(screen.getByText("Botol 30 ml Rp1.500 → Belum ada harga")).toBeTruthy();
    });

    it("shows one block per change, oldest first as the server sends them", () => {
        render(<PoSupplierChangesSection changes={[change(), change({ from_supplier: { slug: "sinar", name: "SINAR" }, to_supplier: { slug: "mawar", name: "MAWAR" }, note: "Stok habis" })]} />);

        expect(screen.getAllByText(/^[A-Z]+ → [A-Z]+$/).map((node) => node.textContent)).toEqual(["HELICONIA → SINAR", "SINAR → MAWAR"]);
    });

    it("shows '<n> baris dipindah ke <label>' on the origin of a line move", () => {
        render(<PoSupplierChangesSection changes={[change({ moved_to: "DPO-011" })]} />);

        expect(screen.getByText("1 baris dipindah ke DPO-011")).toBeTruthy();
    });

    it("shows '<n> baris dipindah dari <label>' on the target of a line move", () => {
        render(<PoSupplierChangesSection changes={[change({ moved_from: "DPO-010" })]} />);

        expect(screen.getByText("1 baris dipindah dari DPO-010")).toBeTruthy();
    });

    it("LQ1: a moved-out line on the origin shows the item and the price before, with no arrow and no 'Belum ada harga'", () => {
        render(<PoSupplierChangesSection changes={[change({ moved_to: "DPO-011", lines: [{ line_slug: "poi-1", item_name: "MFK GLITTER PINK", unit_price_before: 22000, unit_price_after: null }] })]} />);

        expect(screen.getByText("MFK GLITTER PINK Rp22.000")).toBeTruthy();
        expect(screen.queryByText(/Belum ada harga/)).toBeNull();
    });

    it("LQ1: a moved line on the target shows the origin price before and the new price after, in each currency", () => {
        render(<PoSupplierChangesSection changes={[change({ moved_from: "DPO-010", currency_before: "IDR", currency_after: "USD", lines: [{ line_slug: "poi-1", item_name: "MFK GLITTER PINK", unit_price_before: 22000, unit_price_after: 1.4 }] })]} />);

        expect(screen.getByText(`MFK GLITTER PINK ${formatUnitPrice(22000, "IDR")} → ${formatUnitPrice(1.4, "USD")}`)).toBeTruthy();
        expect(screen.getByText("1 baris dipindah dari DPO-010")).toBeTruthy();
    });

    it("LQ1: a line that stays with a price after of 0 shows 'Belum ada harga'", () => {
        render(<PoSupplierChangesSection changes={[change({ lines: [{ line_slug: "poi-1", item_name: "Botol 30 ml", unit_price_before: 1500, unit_price_after: 0 }] })]} />);

        expect(screen.getByText("Botol 30 ml Rp1.500 → Belum ada harga")).toBeTruthy();
    });

    it("hides the section with no change", () => {
        const { container } = render(<PoSupplierChangesSection changes={[]} />);

        expect(container.textContent).toBe("");
        expect(screen.queryByText("Perubahan Supplier")).toBeNull();
    });

    it("hides the section when the server does not send supplier_changes (old server)", () => {
        const { container } = render(<PoSupplierChangesSection changes={undefined} />);

        expect(container.textContent).toBe("");
    });
});
