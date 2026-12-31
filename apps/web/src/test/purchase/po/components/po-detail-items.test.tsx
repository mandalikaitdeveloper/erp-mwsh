// @vitest-environment jsdom
// draft-move-panel ui.md → PO detail (AC18): each item row of a DRAFT opens the panel "Ubah Supplier" with that line only.
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ prodevSources: vi.fn().mockResolvedValue({ items: [] }) }));

import { PoDetailItems } from "@/features/purchase/po/components/po-detail-items";

const onOpenPanel = vi.fn();
const view = (status: ResponsePurchaseOrderDTO["status"], canEdit: boolean) => {
    const po = {
        ...buildPurchaseOrder({ status, itemLines: [{ slug: "poi-a", qty: 3, price: 1000 }, { slug: "poi-b", sku: "SHR-11", name: "Sachet Shrink 11", qty: 1, price: 1000 }] }),
        slug: "po-a",
    };
    return render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <PoDetailItems po={po} corrected={{ lineSlugs: [], chargeIndexes: [] }} canEdit={canEdit} onOpenPanel={onOpenPanel} />
        </QueryClientProvider>,
    );
};

describe("PoDetailItems row action Ubah Supplier", () => {
    test("a DRAFT row opens the panel with its own line only", () => {
        view("DRAFT", true);
        expect(screen.getByRole("columnheader", { name: "Aksi" })).toBeTruthy();
        expect(screen.getAllByRole("button", { name: /^Ubah Supplier/ })).toHaveLength(2);
        const row = screen.getByText("SHR-11").closest("tr")!;
        const button = within(row).getByRole("button", { name: "Ubah Supplier Sachet Shrink 11" });
        fireEvent.click(button);
        expect(onOpenPanel.mock.calls).toEqual([[{ kind: "move", slug: "po-a", lines: ["poi-b"], opener: button }]]);
    });

    test.each(["PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const)("a %s PO shows no action, also for an editor", (status) => {
        view(status, true);
        expect(screen.getByText("SHR-11")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ubah Supplier/ })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Aksi" })).toBeNull();
    });

    test("a DRAFT without the edit right shows no action", () => {
        view("DRAFT", false);
        expect(screen.getByText("SHR-11")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ubah Supplier/ })).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Aksi" })).toBeNull();
    });
});
