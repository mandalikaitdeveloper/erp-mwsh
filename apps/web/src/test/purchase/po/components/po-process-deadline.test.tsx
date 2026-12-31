// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoProcessDeadline } from "@/features/purchase/po/components/po-process-deadline";
import { PurchaseOrderDetailSummary } from "@/features/purchase/po/components/po-detail-summary";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

// Created 2026-12-31 (WIB); the deadline is 2027-01-07.
const po = (status: ResponsePurchaseOrderDTO["status"]): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ status }),
    created_at: new Date("2026-12-31T03:00:00.000Z"),
});
const setToday = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00+07:00`));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    setToday("2027-01-10");
});
afterEach(() => {
    vi.useRealTimers();
});

describe("PoProcessDeadline", () => {
    test("an overdue draft shows the days past the deadline in the destructive color", () => {
        render(<PoProcessDeadline po={po("DRAFT")} />);
        const line = screen.getByText(/Lewat 3 hari/);
        expect(line.textContent).toBe("Batas Ordered: 07/01/2027 · Lewat 3 hari");
        expect(line.className).toContain("text-destructive");
    });

    test("a waiting approval PO with two days left shows the warning color", () => {
        setToday("2027-01-05");
        render(<PoProcessDeadline po={po("PENDING_APPROVAL")} />);
        expect(screen.getByText(/Sisa 2 hari/).className).toContain("text-warning");
    });

    test("an early draft shows only the date in the muted color", () => {
        setToday("2027-01-01");
        render(<PoProcessDeadline po={po("DRAFT")} />);
        const line = screen.getByText("Batas Ordered: 07/01/2027");
        expect(line.className).toContain("text-muted-foreground");
    });

    test("an ordered PO renders nothing", () => {
        const view = render(<PoProcessDeadline po={po("ORDERED")} />);
        expect(view.container.innerHTML).toBe("");
    });
});

describe("placements", () => {
    test("the list table row shows the deadline", () => {
        render(<PurchaseOrderListTable rows={[po("DRAFT")]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        expect(screen.getByText("Batas Ordered: 07/01/2027 · Lewat 3 hari").closest("tbody")).not.toBeNull();
    });

    test("the mobile card shows the deadline", () => {
        render(<PurchaseOrderListCard po={po("DRAFT")} />);
        expect(screen.getByRole("article").textContent).toContain("Batas Ordered: 07/01/2027 · Lewat 3 hari");
    });

    test("the detail summary shows the fact, also on mobile when it is overdue", () => {
        render(<PurchaseOrderDetailSummary po={po("DRAFT")} more={false} />);
        const fact = screen.getByText("Batas Ordered").parentElement;
        expect(fact?.textContent).toBe("Batas Ordered07/01/2027 · Lewat 3 hari");
        expect(fact?.className).not.toContain("hidden");
    });

    test("the detail summary keeps a normal deadline behind the mobile toggle", () => {
        setToday("2027-01-01");
        render(<PurchaseOrderDetailSummary po={po("DRAFT")} more={false} />);
        expect(screen.getByText("Batas Ordered").parentElement?.className).toContain("hidden md:block");
    });

    test("the detail summary of an ordered PO has no deadline fact", () => {
        render(<PurchaseOrderDetailSummary po={po("ORDERED")} more />);
        expect(screen.queryByText("Batas Ordered")).toBeNull();
    });
});
