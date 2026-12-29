/** @vitest-environment jsdom */
// PU3 T51 (transaction-control ui.md → Approval inbox): the column "Jenis", the revision row texts, the link to `#revisi`,
// and the filter "Jenis" that writes `kind` to the URL (BR21, BR23, BR25; AC28, AC32, AC34).
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "@/test/purchase/po/fixtures";
import { validatePurchaseOrderApprovalSearch } from "@/features/purchase/po/components/approval-route";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ children, to, params, hash }: { children: ReactNode; to?: string; params?: { slug: string }; hash?: string }) => (
            <a href={`${(to ?? "").replace("$slug", params?.slug ?? "")}${hash ? `#${hash}` : ""}`}>{children}</a>
        ),
    };
});

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

import { PurchaseOrderApprovalTable } from "@/features/purchase/po/components/po-approval-table";
import { PurchaseApprovalFilterBar } from "@/features/purchase/po/components/po-approval-filter-bar";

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

const revisionRow = (kind: "REVISION" | "SPLIT" | "CANCEL_REMAINDER", slug = "po-rev"): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder(),
    slug,
    approval_kind: kind,
    pending_revision: {
        slug: "rev-1",
        type: kind === "REVISION" ? "AMEND" : kind === "SPLIT" ? "SPLIT" : "CANCEL_REMAINDER",
        reason: "Alasan",
        requested_by: "staff@example.test",
        requested_by_name: "Staff A",
        requested_at: new Date("2027-01-10T03:00:00.000Z"),
        viewer_can_decide: true,
        viewer_can_withdraw: false,
    },
});

afterEach(cleanup);

describe("column Jenis (AC28, AC32, AC34)", () => {
    it("shows the four kinds after the identifier column", () => {
        const base = buildPurchaseOrder();
        renderTable([
            { ...base, slug: "po-new", approval_kind: "NEW_PO" },
            revisionRow("REVISION", "po-r"),
            revisionRow("SPLIT", "po-s"),
            revisionRow("CANCEL_REMAINDER", "po-c"),
        ]);

        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers.slice(0, 2)).toEqual(["Nomor / Draf", "Jenis"]);
        for (const text of ["PO Baru", "Revisi", "Split A/B", "Cancel Sisa"]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    });

    it("reads a row without approval_kind as PO Baru", () => {
        renderTable([buildPurchaseOrder()]);

        expect(screen.getByText("PO Baru")).toBeTruthy();
    });

    it("keeps the badge Supplier diubah beside the column Jenis, also on a revision row", () => {
        renderTable([{ ...revisionRow("REVISION"), supplier_changed: true }]);

        expect(screen.getByText("Supplier diubah")).toBeTruthy();
        expect(screen.getByText("Revisi")).toBeTruthy();
    });
});

describe("revision row (BR21)", () => {
    it("keeps the revision kind, requester and detail anchor on a phone", () => {
        vi.stubGlobal("innerWidth", 390);
        try {
            renderTable([revisionRow("REVISION")]);
            const card = within(screen.getByRole("article"));
            expect(card.getByText("Revisi")).toBeTruthy();
            expect(card.getByText("Staff A")).toBeTruthy();
            expect(card.getByRole("link").getAttribute("href")).toBe("/purchase/po/po-rev#revisi");
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("shows the requester name and the request time of the revision", () => {
        renderTable([revisionRow("REVISION")]);

        expect(screen.getByText("Staff A")).toBeTruthy();
        expect(screen.getByText(new Date("2027-01-10T03:00:00.000Z").toLocaleString("id-ID"))).toBeTruthy();
    });

    it("falls back to the requester email when the name is null", () => {
        const row = revisionRow("REVISION");
        renderTable([{ ...row, pending_revision: { ...row.pending_revision!, requested_by_name: null } }]);

        expect(screen.getByText("staff@example.test")).toBeTruthy();
    });

    it("links a revision row to the detail at #revisi and a new PO to the detail only", () => {
        renderTable([{ ...buildPurchaseOrder(), slug: "po-new", approval_kind: "NEW_PO" }, revisionRow("SPLIT", "po-rev")]);

        const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
        expect(hrefs).toContain("/purchase/po/po-rev#revisi");
        expect(hrefs).toContain("/purchase/po/po-new");
        expect(hrefs.filter((href) => href?.startsWith("/purchase/po/po-new") && href.includes("#"))).toEqual([]);
    });
});

describe("filter Jenis (FD04)", () => {
    const state = (over: Partial<Parameters<typeof PurchaseApprovalFilterBar>[0]["state"]> = {}) => ({
        search: "", setSearch: vi.fn(), setCategory: vi.fn(), setKind: vi.fn(), ...over,
    });

    it("offers all five options and calls setKind with the chosen kind", async () => {
        // jsdom has no pointer capture or scrollIntoView; the Radix Select reads them.
        Element.prototype.hasPointerCapture = () => false;
        Element.prototype.releasePointerCapture = () => undefined;
        Element.prototype.scrollIntoView = () => undefined;
        const setKind = vi.fn();
        render(<PurchaseApprovalFilterBar columnSettings={null} state={state({ setKind })} />);

        fireEvent.keyDown(screen.getByRole("combobox", { name: "Jenis" }), { key: "Enter" });
        const list = await screen.findByRole("listbox");
        expect(within(list).getAllByRole("option").map((option) => option.textContent)).toEqual(["Semua Jenis", "PO Baru", "Revisi", "Split A/B", "Cancel Sisa"]);
        fireEvent.click(within(list).getByRole("option", { name: "Split A/B" }));

        expect(setKind).toHaveBeenCalledWith("SPLIT");
    });

    it("shows the kind of the URL as the selected value", () => {
        render(<PurchaseApprovalFilterBar columnSettings={null} state={state({ kind: "CANCEL_REMAINDER" })} />);

        expect(screen.getByRole("combobox", { name: "Jenis" }).textContent).toBe("Cancel Sisa");
    });

    it("keeps a valid kind in the search and drops a bad value (all kinds)", () => {
        expect(validatePurchaseOrderApprovalSearch({ kind: "REVISION" }).kind).toBe("REVISION");
        expect(validatePurchaseOrderApprovalSearch({ kind: "AMEND" }).kind).toBeUndefined();
    });
});
