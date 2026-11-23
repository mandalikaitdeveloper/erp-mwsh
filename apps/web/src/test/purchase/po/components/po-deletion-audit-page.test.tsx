/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { QueryPurchaseOrderDeletionAuditDTO, ResponsePurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to}>{children}</a>,
    useNavigate: () => vi.fn(),
}));

import { PurchaseOrderDeletionAuditDetail, PurchaseOrderDeletionAuditPage } from "@/features/purchase/po/components/po-deletion-audit-page";

const search: QueryPurchaseOrderDeletionAuditDTO = { page: 1, take: 20 };
const audit: ResponsePurchaseOrderDeletionAuditDTO = {
    id: "09f48792-6948-4b57-bfab-5b8fa029ee2c",
    po_slug: "draft",
    po_number: "PO-202609-0001",
    po_version: 1,
    actor_email: "user@test.local",
    reason: "Draft percobaan",
    created_at: new Date("2026-09-29T00:00:00.000Z"),
    category: "LOCAL",
    supplier_name: "Supplier",
    snapshot: null,
};

function renderWithData(component: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(deletionAuditQueries.list(search).queryKey, { items: [audit], total: 1, page: 1, take: 20, query: search });
    client.setQueryData(deletionAuditQueries.detail(audit.id).queryKey, audit);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return render(component, { wrapper });
}

describe("purchase order deletion audit wording", () => {
    test("shows the deletion history title and column", () => {
        renderWithData(<PurchaseOrderDeletionAuditPage search={search} />);
        expect(screen.getByRole("heading", { name: "Riwayat penghapusan" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Catatan penghapusan" })).toBeTruthy();
    });

    test("labels the deletion reason in the audit detail", () => {
        renderWithData(<PurchaseOrderDeletionAuditDetail id={audit.id} />);
        expect(screen.getByText("Catatan: Draft percobaan")).toBeTruthy();
    });
});
