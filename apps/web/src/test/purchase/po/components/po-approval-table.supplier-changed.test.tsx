/** @vitest-environment jsdom */
// PU2 T52 (draft-flexibility): the approval inbox row shows the badge "Supplier diubah" only when `supplier_changed` is true (BR21, AC31, AB7).
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "@/test/purchase/po/fixtures";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a> };
});

import { PurchaseOrderApprovalTable } from "@/features/purchase/po/components/po-approval-table";

const renderTable = (rows: ResponsePurchaseOrderDTO[]) =>
    render(
        <PurchaseOrderApprovalTable
            data={rows}
            total={rows.length}
            page={1}
            pageSize={25}
            isLoading={false}
            isError={false}
            onRetry={vi.fn()}
            onPageChange={vi.fn()}
            onPageSizeChange={vi.fn()}
        />,
    );

afterEach(cleanup);

describe("PO approval inbox badge 'Supplier diubah' (BR21, AC31)", () => {
    it("shows the badge when supplier_changed is true", () => {
        renderTable([{ ...buildPurchaseOrder(), supplier_changed: true }]);

        expect(screen.getByText("Supplier diubah")).toBeTruthy();
    });

    it("shows no badge when supplier_changed is false", () => {
        renderTable([{ ...buildPurchaseOrder(), supplier_changed: false }]);

        expect(screen.queryByText("Supplier diubah")).toBeNull();
    });

    it("shows no badge when the server does not send supplier_changed (old server)", () => {
        renderTable([buildPurchaseOrder()]);

        expect(screen.queryByText("Supplier diubah")).toBeNull();
    });

    it("marks only the row that has the flag", () => {
        const base = buildPurchaseOrder();
        renderTable([
            { ...base, slug: "po-a", supplier_changed: true },
            { ...base, slug: "po-b", supplier_changed: false },
        ]);

        expect(screen.getAllByText("Supplier diubah")).toHaveLength(1);
    });
});
