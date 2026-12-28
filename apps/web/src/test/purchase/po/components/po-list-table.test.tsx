// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { buildLedgerPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

const po = (slug: string, estimated: Date | null | undefined): ResponsePurchaseOrderDTO => ({
    ...buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }),
    slug,
    po_number: `PO-${slug}`,
    estimated_completion_date: estimated,
});
const renderTable = (rows: ResponsePurchaseOrderDTO[], showEstimate?: boolean) =>
    render(<PurchaseOrderListTable rows={rows} total={rows.length} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} showEstimate={showEstimate} />);
const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

describe("column Estimasi Selesai (BR14, AC16, AC17)", () => {
    test("AC16: tab Terbuka shows the date as dd/MM/yyyy after Tanggal PO", () => {
        renderTable([po("a", new Date("2027-03-31T00:00:00.000Z"))], true);
        const list = headers();
        expect(list.indexOf("Estimasi Selesai")).toBe(list.indexOf("Tanggal PO") + 1);
        expect(screen.getByText("31/03/2027")).toBeTruthy();
    });

    test("AC17: a null estimate shows LT belum diisi", () => {
        renderTable([po("a", null), po("b", undefined)], true);
        expect(screen.getAllByText("LT belum diisi")).toHaveLength(2);
    });

    test("the other tabs do not show the column", () => {
        renderTable([po("a", new Date("2027-03-31T00:00:00.000Z"))]);
        expect(headers()).not.toContain("Estimasi Selesai");
        expect(screen.queryByText("31/03/2027")).toBeNull();
        expect(screen.queryByText("LT belum diisi")).toBeNull();
    });
});

describe("column Nomor without a po_number (ui.md: Draf (belum bernomor))", () => {
    test("shows 'Draf (belum bernomor)' for a PO without po_number and the number for the others", () => {
        renderTable([{ ...po("a", null), po_number: null }, po("b", null)]);
        expect(screen.getByText("Draf (belum bernomor)")).toBeTruthy();
        expect(screen.getByText("PO-b")).toBeTruthy();
        expect(screen.queryByText("Draft a")).toBeNull();
    });
});
