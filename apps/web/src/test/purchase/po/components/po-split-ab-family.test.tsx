// @vitest-environment jsdom
// PU3 T50: the line "PO Split A/B" of the detail (BR26, AC34, AC35). Only a PO of a split family shows it.
import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PurchaseOrderSplitFamilyDTO } from "@erp/shared/purchase/po/revision/revision.schema";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: Record<string, string> }) => (
        <a href={to} data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
}));

import { PoSplitAbFamily } from "@/features/purchase/po/components/po-split-ab-family";

const familyAB: PurchaseOrderSplitFamilyDTO = {
    base_number: "POL20270110001",
    suffix: "A",
    family: [
        { slug: "po-a", po_number: "POL20270110001-A", status: "PARTIALLY_RECEIVED" },
        { slug: "po-b", po_number: "POL20270110001-B", status: "ORDERED" },
    ],
};

const line = () => screen.getByRole("group", { name: "PO Split A/B" });

describe("PoSplitAbFamily", () => {
    test("AC34: lists the PO itself marked '(PO ini)' as plain text and PO B as a link to its detail", () => {
        render(<PoSplitAbFamily split={familyAB} currentSlug="po-a" />);
        expect(line().textContent).toContain("PO Split A/B");
        expect(within(line()).getByText("POL20270110001-A (PO ini)")).toBeDefined();
        expect(within(line()).queryByRole("link", { name: /POL20270110001-A/ })).toBeNull();
        const link = within(line()).getByRole("link", { name: /POL20270110001-B/ });
        expect(link.getAttribute("data-to")).toBe("/purchase/po/$slug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ slug: "po-b" }));
    });

    test("the mark follows the PO that is open, not the letter A", () => {
        render(<PoSplitAbFamily split={{ ...familyAB, suffix: "B" }} currentSlug="po-b" />);
        expect(within(line()).getByText("POL20270110001-B (PO ini)")).toBeDefined();
        expect(within(line()).getByRole("link", { name: /POL20270110001-A/ }).getAttribute("data-params")).toBe(JSON.stringify({ slug: "po-a" }));
    });

    test("AC35: a second split adds PO C to the list, and each other PO is a link", () => {
        const familyABC: PurchaseOrderSplitFamilyDTO = {
            ...familyAB,
            family: [...familyAB.family, { slug: "po-c", po_number: "POL20270110001-C", status: "ORDERED" }],
        };
        render(<PoSplitAbFamily split={familyABC} currentSlug="po-a" />);
        expect(within(line()).getAllByRole("link").map((link) => link.textContent)).toEqual([
            expect.stringContaining("POL20270110001-B"),
            expect.stringContaining("POL20270110001-C"),
        ]);
    });

    test("a PO of the family without a number shows its slug", () => {
        render(<PoSplitAbFamily split={{ ...familyAB, family: [familyAB.family[0]!, { slug: "po-b", po_number: null, status: "PENDING_APPROVAL" }] }} currentSlug="po-a" />);
        expect(within(line()).getByRole("link", { name: /po-b/ })).toBeDefined();
    });

    test.each([null, undefined])("shows nothing without a split family (%s)", (split) => {
        const { container } = render(<PoSplitAbFamily split={split} currentSlug="po-a" />);
        expect(container.textContent).toBe("");
    });
});
