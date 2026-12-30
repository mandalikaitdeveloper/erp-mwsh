// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
import { buildLedgerPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
vi.mock("@/features/purchase/po/components/po-items-dialog", () => ({ PurchaseOrderItemsDialog: () => null }));

afterEach(cleanup);

const po = (slug: string, overrides: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }),
    slug,
    po_number: `PO-${slug}`,
    ...overrides,
});

const renderTable = (rows: ResponsePurchaseOrderDTO[], selectable?: boolean) =>
    render(<PurchaseOrderListTable rows={rows} total={rows.length} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} selectable={selectable} />);
const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);
const bodyRow = (slug: string) => screen.getByText(`PO-${slug}`).closest("tr")!;

describe("PO list columns: Sumber and Priority (BR3, BR4, L525)", () => {
    test("the headers Sumber and Priority exist, after the identifier", () => {
        renderTable([po("a")]);
        const list = headers();
        expect(list).toContain("Sumber");
        expect(list).toContain("Priority");
        expect(list.indexOf("Sumber")).toBeGreaterThan(list.indexOf("Nomor / Draf"));
    });

    test("draft rows put the supplier next to the identifier and end with detail", () => {
        renderTable([po("a", { status: "DRAFT", po_number: null })], true);
        expect(headers().slice(1)).toEqual([
            "Nomor / Draf", "Supplier", "Tanggal PO", "Sumber", "Priority", "Status", "Item", "Qty Pesan", "Detail",
        ]);
        const cells = screen.getByText("Draft a").closest("tr")!.cells;
        expect(cells[2].textContent).toContain(po("a").supplier.name);
        expect(cells[0].dataset.pinSide).toBe("left");
        expect(cells[1].dataset.pinSide).toBe("left");
        expect(cells[cells.length - 1].dataset.pinSide).toBe("right");
        expect(cells[cells.length - 1].querySelector("a")?.getAttribute("data-to")).toBe("/purchase/po/$slug");
    });

    test("reset restores all four hidden draft columns to their default visibility", async () => {
        localStorage.setItem("purchase-po-drafts-visibility", "{}");
        const rows = [po("a", { status: "DRAFT", po_number: null })];
        const view = renderTable(rows, true);
        const defaults = ["Nomor / Draf", "Supplier", "Tanggal PO", "Sumber", "Priority", "Status", "Item", "Qty Pesan", "Detail"];
        expect(headers().slice(1)).toHaveLength(defaults.length + 4);
        fireEvent.click(screen.getByRole("button", { name: "Kolom" }));
        fireEvent.click(await screen.findByRole("button", { name: "Reset ke Default" }));
        view.unmount();
        renderTable(rows, true);
        expect(headers().slice(1)).toEqual(defaults);
    });

    // AC3, AC22 (badge), AC4
    test.each([
        ["FORECAST_WORK_ORDER", "Work Order"],
        ["MIXED", "Work Order"],
        ["MANUAL", "Manual"],
    ] as const)("the source %s shows the badge %s", (source, text) => {
        renderTable([po("a", { source })]);
        expect(within(bodyRow("a")).getByText(text)).toBeDefined();
    });

    test.each([
        ["PRIORITY", "Priority"],
        ["NON_PRIORITY", "Non-Priority"],
        ["MIXED", "Mixed Priority"],
    ] as const)("the Priority summary %s shows the badge %s", (priority_summary, text) => {
        renderTable([po("a", { priority_summary })]);
        expect(within(bodyRow("a")).getByText(text)).toBeDefined();
    });

    test("a PO with 0 lines (null summary) shows no Priority badge", () => {
        renderTable([po("a", { priority_summary: null })]);
        for (const text of ["Priority", "Non-Priority", "Mixed Priority"]) expect(within(bodyRow("a")).queryByText(text)).toBeNull();
    });
});

describe("PO list row state below the identifier (BR10, ui.md)", () => {
    test("a draft with a correction request shows Revisi diminta", () => {
        renderTable([po("a", { status: "DRAFT", correction_requested: true })]);
        const cell = bodyRow("a").querySelector("td")!;
        expect(within(bodyRow("a")).getByLabelText("PO perlu koreksi").textContent).toContain("Revisi diminta");
        expect(cell.textContent).toContain("Revisi diminta");
    });

    test("a draft with 3 blockers shows 3 persyaratan belum terpenuhi", () => {
        renderTable([po("a", { status: "DRAFT", blocker_count: 3 })]);
        expect(within(bodyRow("a")).getByText("3 persyaratan belum terpenuhi")).toBeDefined();
    });

    test("a draft without blockers and without a correction request shows no state", () => {
        renderTable([po("a", { status: "DRAFT", blocker_count: 0 })]);
        expect(within(bodyRow("a")).queryByText(/persyaratan belum terpenuhi/)).toBeNull();
        expect(within(bodyRow("a")).queryByText("Revisi diminta")).toBeNull();
    });

    test("a PO after the draft (null blocker count) shows no blocker state", () => {
        renderTable([po("a", { status: "ORDERED", blocker_count: null })]);
        expect(within(bodyRow("a")).queryByText(/persyaratan belum terpenuhi/)).toBeNull();
    });

    test("a revision row shows the revision state only", () => {
        renderTable([po("a", { status: "DRAFT", correction_requested: true, blocker_count: 2 })]);
        expect(within(bodyRow("a")).getByText("Revisi diminta")).toBeDefined();
        expect(within(bodyRow("a")).queryByText(/persyaratan belum terpenuhi/)).toBeNull();
    });
});

describe("PO list selection column (BR12, ui.md)", () => {
    test("a selectable table (tabs Draft and Revision) has a row checkbox", () => {
        renderTable([po("a", { status: "DRAFT" })], true);
        expect(within(bodyRow("a")).getByRole("checkbox", { name: "Select row" })).toBeDefined();
        expect(screen.getByRole("checkbox", { name: "Select all" })).toBeDefined();
    });

    test("every other tab has no selection column", () => {
        renderTable([po("a")]);
        expect(screen.queryByRole("checkbox")).toBeNull();
    });
});

describe("PO list card shows the same badges and states", () => {
    test("source, Priority, and the revision state", () => {
        render(<PurchaseOrderListCard po={po("a", { source: "MIXED", priority_summary: "MIXED", status: "DRAFT", correction_requested: true })} />);
        expect(screen.getByText("Work Order")).toBeDefined();
        expect(screen.getByText("Mixed Priority")).toBeDefined();
        expect(screen.getByLabelText("PO perlu koreksi").textContent).toContain("Revisi diminta");
    });

    test("the checkbox name is the visible label plus the supplier for a draft, and the number for a numbered PO", () => {
        const view = render(<PurchaseOrderListCard po={po("a", { po_number: null, status: "DRAFT" })} onSelectedChange={() => {}} />);
        expect(screen.getByRole("checkbox", { name: "Pilih Draft a Supplier A" })).toBeDefined();
        view.unmount();
        render(<PurchaseOrderListCard po={po("b", { status: "DRAFT" })} onSelectedChange={() => {}} />);
        expect(screen.getByRole("checkbox", { name: "Pilih PO-b" })).toBeDefined();
    });

    test("a manual draft with blockers", () => {
        render(<PurchaseOrderListCard po={po("a", { source: "MANUAL", status: "DRAFT", blocker_count: 3 })} />);
        expect(screen.getByText("Manual")).toBeDefined();
        expect(screen.getByText("3 persyaratan belum terpenuhi")).toBeDefined();
    });
});
