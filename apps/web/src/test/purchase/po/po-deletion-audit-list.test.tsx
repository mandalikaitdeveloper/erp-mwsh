// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseOrderDeletionAuditSchema, type QueryPurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PurchaseOrderDeletionAuditPage } from "@/features/purchase/po/components/po-deletion-audit-page";

const navigate = vi.fn();
const retry = vi.fn();
const result = vi.fn();
const row = ResponsePurchaseOrderDeletionAuditSchema.parse({
    id: "09f48792-6948-4b57-bfab-5b8fa029ee2c", po_slug: "po-abc", po_number: null, po_version: 3,
    actor_email: "buyer@example.test", reason: "Digabung ke DPO-001", created_at: "2026-12-01T19:10:11.000Z",
    category: "LOCAL", supplier_name: "PT Aroma",
});
const initial = { page: 2, take: 20, category: "LOCAL" } as const;
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => key === poPermission("LOCAL", "read") }),
}));
vi.mock("@tanstack/react-query", async (load) => ({
    ...await load<typeof import("@tanstack/react-query")>(), useQuery: () => result(),
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigate,
    Link: ({ children, to, params, search, "aria-label": label }: {
        children: ReactNode; to: string; params?: { id: string }; search?: unknown; "aria-label"?: string;
    }) => <a href={to.replace("$id", params?.id ?? "")} data-search={JSON.stringify(search)} aria-label={label}>{children}</a>,
}));

beforeEach(() => {
    vi.clearAllMocks();
    result.mockReturnValue({ data: { items: [row], total: 52 }, refetch: retry });
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

const list = (search: QueryPurchaseOrderDeletionAuditDTO = initial) => <PurchaseOrderDeletionAuditPage search={search} />;
const nextSearch = () => navigate.mock.calls.at(-1)?.[0].search(initial);

describe("Draft Logs list", () => {
    test("keeps a single paged list across desktop, tablet and phone layouts", () => {
        render(list());
        const link = screen.getByRole("link", { name: "Lihat Detail po-abc" });
        expect(link.getAttribute("href")).toBe("/purchase/po/deleted-drafts/" + row.id);
        expect(link.getAttribute("data-search")).toBe("true");
        expect(link.closest("td")?.classList.contains("text-center")).toBe(true);
        expect(screen.getByRole("table").textContent).toContain("Digabung ke DPO-001");
        for (const width of [1023, 320, 1024]) {
            act(() => {
                vi.stubGlobal("innerWidth", width);
                window.dispatchEvent(new Event("resize"));
            });
            expect(screen.getAllByRole("link", { name: "Lihat Detail po-abc" })).toHaveLength(1);
            expect(screen.queryAllByRole("article")).toHaveLength(width < 1024 ? 1 : 0);
            if (width < 1024) {
                expect(screen.queryByRole("table")).toBeNull();
                const card = within(screen.getByRole("article"));
                expect(card.getByText(row.actor_email)).toBeTruthy();
                expect(card.getByText("Digabung ke DPO-001")).toBeTruthy();
            }
        }
        fireEvent.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
        expect(nextSearch()).toEqual({ ...initial, page: 3 });
    });

    test("debounces draft code, resets the page, and respects back navigation", () => {
        vi.useFakeTimers();
        const view = render(list());
        const search = screen.getByRole("textbox", { name: "Cari kode draf PO" });
        fireEvent.change(search, { target: { value: " po-x " } });
        expect(navigate).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(510));
        expect(nextSearch()).toEqual({ ...initial, page: 1, search: "po-x" });
        view.rerender(list({ ...initial, search: "po-y" }));
        expect(screen.getByDisplayValue("po-y")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(nextSearch()).toEqual({ page: 1, take: 20, search: undefined, category: undefined });
    });

    test("offers only readable categories and starts at page one when the category changes", async () => {
        Element.prototype.scrollIntoView = vi.fn();
        render(list());
        fireEvent.click(screen.getByRole("combobox", { name: "Kategori PO" }));
        expect(await screen.findByRole("option", { name: "Lokal" })).toBeTruthy();
        expect(screen.queryByRole("option", { name: "Impor" })).toBeNull();
        expect(screen.queryByRole("option", { name: "Fragrance" })).toBeNull();
        fireEvent.click(screen.getByRole("option", { name: "Semua kategori" }));
        expect(nextSearch()).toEqual({ ...initial, category: undefined, page: 1 });
    });

    test("retains reload, distinguishes an empty search and hides stale rows on error", () => {
        const view = render(list());
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(retry).toHaveBeenCalledTimes(1);
        result.mockReturnValue({ data: { items: [], total: 0 } });
        view.rerender(list());
        expect(screen.getByText(/Tidak ada draf terhapus yang cocok/)).toBeTruthy();
        view.rerender(list({ page: 1, take: 20 }));
        expect(screen.getByText("Belum ada draf yang dihapus.")).toBeTruthy();
        result.mockReturnValue({ isError: true, data: { items: [row], total: 52 }, refetch: retry });
        view.rerender(list());
        expect(screen.getByRole("alert")).toBeTruthy();
        expect(screen.queryByText("PT Aroma")).toBeNull();
    });
});
