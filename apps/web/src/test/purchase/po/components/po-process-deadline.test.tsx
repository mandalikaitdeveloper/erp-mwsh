// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderDetailSummary } from "@/features/purchase/po/components/po-detail-summary";
import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a> }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

const listRows = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock("@/features/purchase/po/use.po", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/use.po")>()),
    usePurchaseOrderInfinite: () => ({
        data: { pages: [{ items: listRows.items, total: listRows.items.length, page: 1, take: 25 }] },
        isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
    }),
}));

// Created 2026-12-31 (WIB); the deadline is 2027-01-07.
const po = (status: ResponsePurchaseOrderDTO["status"], createdAt = "2026-12-31T03:00:00.000Z"): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ status }),
    created_at: new Date(createdAt),
});
// Created 2026-12-21 (WIB); the deadline is 2026-12-28.
const overdue = () => po("DRAFT", "2026-12-21T03:00:00.000Z");
const setToday = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00+07:00`));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    setToday("2026-12-31");
});
afterEach(() => {
    vi.useRealTimers();
});

const renderTable = (row: ResponsePurchaseOrderDTO, showDeadline?: boolean) =>
    render(<PurchaseOrderListTable rows={[row]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} showDeadline={showDeadline} />);
const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent);
const bodyCells = () => screen.getAllByRole("row")[1]!.querySelectorAll("td");
const deadlineCell = () => bodyCells()[headers().indexOf("Batas Ordered")]!;

describe("list table column Batas Ordered", () => {
    test("it follows Tanggal PO and shows the date with an overdue object status", () => {
        renderTable(overdue(), true);
        expect(headers().indexOf("Batas Ordered")).toBe(headers().indexOf("Tanggal PO") + 1);
        expect(deadlineCell().textContent).toBe("28/12/2026Lewat 3 hari");
        const status = screen.getByText("Lewat 3 hari");
        expect(status.className).toContain("text-destructive");
        expect(status.className).not.toMatch(/font-(semibold|bold)/);
        expect(status.querySelector("svg")).toBeNull();
        expect(deadlineCell().querySelector("svg")).toBeNull();
        expect(screen.getByText("28/12/2026").className).not.toMatch(/text-(destructive|warning)/);
    });

    test("the identifier cell has no deadline text", () => {
        renderTable(overdue(), true);
        expect(bodyCells()[0]!.textContent).not.toMatch(/Batas Ordered|Lewat/);
    });

    test("a tab without showDeadline has no column", () => {
        renderTable(overdue());
        expect(headers()).not.toContain("Batas Ordered");
        expect(screen.queryByText("Lewat 3 hari")).toBeNull();
    });

    test("a deadline with more than two days left shows only the date", () => {
        renderTable(po("DRAFT"), true);
        expect(deadlineCell().textContent).toBe("07/01/2027");
    });

    test.each([
        ["2027-01-05", "Sisa 2 hari"],
        ["2027-01-07", "Hari ini"],
    ])("on %s the status is %s in the warning color", (today, text) => {
        setToday(today);
        renderTable(po("PENDING_APPROVAL"), true);
        expect(screen.getByText(text).className).toContain("text-warning");
        expect(deadlineCell().textContent).toBe(`07/01/2027${text}`);
    });

    test("an ordered PO leaves the cell empty", () => {
        renderTable(po("ORDERED"), true);
        expect(deadlineCell().textContent).toBe("");
    });
});

describe("list per tab", () => {
    test.each(["draft", "waiting_approval", "revision"] as const)("the tab %s has the deadline in the table and on the card", (tab) => {
        listRows.items = [overdue()];
        render(<PurchaseOrderInfiniteDocumentList query={{ tab }} emptyTitle="Kosong" />);
        expect(headers()).toContain("Batas Ordered");
        expect(screen.getByRole("article").textContent).toContain("Batas Ordered");
    });

    // The row is a draft, so only the tab can hide the deadline.
    test.each(["ordered", "cancelled"] as const)("the tab %s has no deadline", (tab) => {
        listRows.items = [overdue()];
        render(<PurchaseOrderInfiniteDocumentList query={{ tab }} emptyTitle="Kosong" />);
        expect(headers()).toContain("Tanggal PO");
        expect(headers()).not.toContain("Batas Ordered");
        expect(screen.getByRole("article").textContent).not.toContain("Batas Ordered");
    });
});

describe("mobile card", () => {
    test("one row holds the label, the date, and the status", () => {
        render(<PurchaseOrderListCard po={overdue()} showDeadline />);
        const row = screen.getByText("Lewat 3 hari").parentElement!;
        expect(row.textContent).toBe("Batas Ordered28/12/2026Lewat 3 hari");
        expect(row.querySelector("svg")).toBeNull();
    });

    test("a normal deadline has the label and the date only", () => {
        render(<PurchaseOrderListCard po={po("DRAFT")} showDeadline />);
        expect(screen.getByText("Batas Ordered").closest("div")!.textContent).toBe("Batas Ordered07/01/2027");
    });

    test("without showDeadline the card shows nothing", () => {
        render(<PurchaseOrderListCard po={overdue()} />);
        expect(screen.getByRole("article").textContent).not.toMatch(/Batas Ordered|Lewat/);
    });
});

describe("detail summary", () => {
    test("the fact shows the date with the status below, also on mobile when overdue", () => {
        render(<PurchaseOrderDetailSummary po={overdue()} more={false} />);
        const fact = screen.getByText("Batas Ordered").parentElement!;
        expect(fact.textContent).toBe("Batas Ordered28/12/2026Lewat 3 hari");
        expect(fact.className).not.toContain("hidden");
        const status = screen.getByText("Lewat 3 hari");
        expect(status.className).toContain("block");
        expect(status.className).toContain("text-destructive");
    });

    test("a normal deadline stays behind the mobile toggle", () => {
        render(<PurchaseOrderDetailSummary po={po("DRAFT")} more={false} />);
        const fact = screen.getByText("Batas Ordered").parentElement!;
        expect(fact.textContent).toBe("Batas Ordered07/01/2027");
        expect(fact.className).toContain("hidden md:block");
    });

    test("an ordered PO has no deadline fact", () => {
        render(<PurchaseOrderDetailSummary po={po("ORDERED")} more />);
        expect(screen.queryByText("Batas Ordered")).toBeNull();
    });
});
