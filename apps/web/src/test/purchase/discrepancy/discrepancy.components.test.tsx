// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

Element.prototype.scrollIntoView = vi.fn();

import { validatePurchaseOrderDiscrepancySearch } from "@/features/purchase/discrepancy/components/discrepancy-route";
import { PurchaseOrderDiscrepancyTable } from "@/features/purchase/discrepancy/components/discrepancy-table";
import { PurchaseOrderDiscrepancyFilterBar } from "@/features/purchase/discrepancy/components/discrepancy-filter-bar";

const item = {
  po_item_slug: "item-a", po_slug: "po-a", po_number: "PO-1", po_date: "2026-09-01T00:00:00.000Z",
  category: "LOCAL" as const, supplier: { slug: "sup-a", code: "SUP", name: "Supplier" },
  rm: { slug: "rm-a", code: null, name: "RM", uom: null }, destination_warehouse: null,
  ordered_qty: 0, net_received_qty: 0, missing_qty: 1, missing_value_idr: 0, last_receipt_date: "2026-09-03T00:00:00.000Z",
};

describe("purchase discrepancy presentation boundaries", () => {
  test("strips stale URL parameters", () => {
    expect(validatePurchaseOrderDiscrepancySearch({ page: "1", stale: "bookmark" })).not.toHaveProperty("stale");
  });

  test("renders hydrated date strings, nullable warehouse, and pager", () => {
    const onPageChange = vi.fn();
    render(<PurchaseOrderDiscrepancyTable items={[item]} isLoading={false} page={1} pageCount={2} onPageChange={onPageChange} />);
    expect(screen.getByText("PO-1")).toBeDefined();
    expect(screen.getAllByText("-").length).toBeGreaterThan(0);
    expect(screen.getByText("Halaman 1 dari 2")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  test("keeps the pager visible for an empty out-of-range page", () => {
    const onPageChange = vi.fn();
    render(<PurchaseOrderDiscrepancyTable items={[]} isLoading={false} page={2} pageCount={2} onPageChange={onPageChange} />);
    expect(screen.getByText("Tidak ada selisih penerimaan.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Sebelumnya" }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  test("accepts only categories from the shared query contract", () => {
    const onCategory = vi.fn();
    const view = render(<PurchaseOrderDiscrepancyFilterBar search="" onSearch={vi.fn()} onCategory={onCategory} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Local" }));
    expect(onCategory).toHaveBeenCalledWith("LOCAL");
    view.rerender(<PurchaseOrderDiscrepancyFilterBar search="" category="LOCAL" onSearch={vi.fn()} onCategory={onCategory} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Kategori" }));
    fireEvent.click(screen.getByRole("option", { name: "Semua kategori" }));
    expect(onCategory).toHaveBeenLastCalledWith(undefined);
  });
});
