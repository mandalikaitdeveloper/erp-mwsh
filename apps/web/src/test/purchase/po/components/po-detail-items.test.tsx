// @vitest-environment jsdom
// draft-flexibility ui.md U3 (user 2026-12-30): each item row of a DRAFT opens Ganti Supplier with that line checked.
import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ prodevSources: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search, params, ...rest }: { children: ReactNode; to?: string; search?: unknown; params?: unknown }) => (
        <a href={to} data-to={to} data-search={JSON.stringify(search)} data-params={JSON.stringify(params)} {...rest}>{children}</a>
    ),
}));

import { PoDetailItems } from "@/features/purchase/po/components/po-detail-items";

const view = (status: ResponsePurchaseOrderDTO["status"], canEdit: boolean) => {
    const po = {
        ...buildPurchaseOrder({ status, itemLines: [{ slug: "poi-a", qty: 3, price: 1000 }, { slug: "poi-b", sku: "SHR-11", name: "Sachet Shrink 11", qty: 1, price: 1000 }] }),
        slug: "po-a",
    };
    return render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <PoDetailItems po={po} corrected={{ lineSlugs: [], chargeIndexes: [] }} canEdit={canEdit} />
        </QueryClientProvider>,
    );
};

describe("PoDetailItems row action Ganti Supplier", () => {
    test("a DRAFT row links to the supplier page of the draft with its own line only", () => {
        view("DRAFT", true);
        expect(screen.getByRole("columnheader", { name: "Aksi" })).toBeTruthy();
        expect(screen.getAllByRole("link", { name: /^Ganti Supplier/ })).toHaveLength(2);
        const row = screen.getByText("SHR-11").closest("tr")!;
        const link = within(row).getByRole("link", { name: "Ganti Supplier Sachet Shrink 11" });
        expect(link.getAttribute("data-to")).toBe("/purchase/po/$slug/supplier");
        expect(JSON.parse(link.getAttribute("data-params")!)).toEqual({ slug: "po-a" });
        expect(JSON.parse(link.getAttribute("data-search")!)).toEqual({ lines: "poi-b" });
    });

    test.each(["PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const)("a %s PO shows no action, also for an editor", (status) => {
        view(status, true);
        expect(screen.getByText("SHR-11")).toBeTruthy();
        expect(screen.queryByRole("link", { name: /Ganti Supplier/ })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Aksi" })).toBeNull();
    });

    test("a DRAFT without the edit right shows no action", () => {
        view("DRAFT", false);
        expect(screen.getByText("SHR-11")).toBeTruthy();
        expect(screen.queryByRole("link", { name: /Ganti Supplier/ })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Aksi" })).toBeNull();
    });
});
