// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoDetailHeader } from "@/features/purchase/po/components/po-detail-header";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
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

describe("PO identifiers match the detail header", () => {
    test.each([
        [null, "Draft po-d83d510d-eec"],
        ["POL20261204001", "POL20261204001"],
    ] as const)("uses the detail identifier when po_number is %s", (po_number, expected) => {
        const order = { ...po("po-d83d510d-eec", null), po_number };
        render(<PoDetailHeader po={order} listRoute="/purchase/po" />);
        const title = screen.getByRole("heading", { level: 1 }).textContent;
        expect(title).toBe(expected);
        renderTable([order]);
        render(<PurchaseOrderListCard po={order} />);
        expect(screen.getByRole("table").querySelector("tbody a")?.textContent).toBe(title);
        expect(screen.getByRole("article").querySelector("a")?.textContent).toBe(title);
        expect(screen.queryByText("Draf (belum bernomor)")).toBeNull();
    });
});
