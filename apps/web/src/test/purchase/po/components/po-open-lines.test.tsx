// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { PurchaseOrderOpenLinesCard } from "@/features/purchase/po/components/po-open-lines-card";
import { PurchaseOrderOpenLinesTable } from "@/features/purchase/po/components/po-open-lines-table";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params }: { children: ReactNode; params: { slug: string } }) =>
        <a href={`/purchase/po/${params.slug}`}>{children}</a>,
}));

const futureDate = (days: number): Date => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
};

const line = {
    po_slug: "po-a",
    po_number: "PO-202608-0001",
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    estimated_arrival_date: futureDate(5),
    status: "PARTIALLY_RECEIVED" as const,
    supplier: { slug: "sup-a", name: "Supplier A" },
    rm: { slug: "rm-a", code: "RM-001", name: "Alcohol" },
    uom: "KG",
    ordered_qty: 120,
    net_received_qty: 40,
    open_qty: 80,
};

describe("PO open-line renderers", () => {
    test("desktop table renders the ETA column and a Detail link", () => {
        render(<PurchaseOrderOpenLinesTable rows={[line]} total={1} page={1} pageSize={25} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);
        for (const heading of ["Kode PO", "RM", "Supplier", "Status", "Tanggal PO", "Estimasi Tiba", "Order / Terima / Open"]) {
            expect(screen.getByText(heading)).toBeDefined();
        }
        expect(screen.getByText("Alcohol")).toBeDefined();
        expect(screen.getByText("RM-001")).toBeDefined();
        expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
        expect(screen.getAllByText("5 hari lagi").length).toBeGreaterThan(0);
        expect(screen.getByRole("link", { name: "PO-202608-0001" }).getAttribute("href")).toBe("/purchase/po/po-a");
        expect(screen.getByRole("link", { name: /detail/i }).getAttribute("href")).toBe("/purchase/po/po-a");
    });

    test("mobile card exposes ETA, the combined quantity, and a Detail button", () => {
        render(<PurchaseOrderOpenLinesCard line={line} />);
        expect(screen.getByText("Alcohol")).toBeDefined();
        expect(screen.getByText("Supplier A")).toBeDefined();
        expect(screen.getByText("120 / 40 / 80 KG")).toBeDefined();
        expect(screen.getByText(/5 hari lagi/)).toBeDefined();
        expect(screen.getByRole("link", { name: /detail/i })).toBeDefined();
    });
});
