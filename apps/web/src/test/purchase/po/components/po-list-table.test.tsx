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

const po = (slug: string): ResponsePurchaseOrderDTO => ({
    ...buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }),
    slug,
    po_number: `PO-${slug}`,
});
const renderTable = (rows: ResponsePurchaseOrderDTO[]) =>
    render(<PurchaseOrderListTable rows={rows} total={rows.length} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);

describe("PO identifiers match the detail header", () => {
    test.each([
        [null, "Draft po-d83d510d-eec"],
        ["POL20261204001", "POL20261204001"],
    ] as const)("uses the detail identifier when po_number is %s", (po_number, expected) => {
        const order = { ...po("po-d83d510d-eec"), po_number };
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
