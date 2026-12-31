/** @vitest-environment jsdom */
// draft-move-panel T18 (ui.md → PO detail; BR3, BR14, BR15; AC16, AC18): the detail page holds the two side panels.
import { beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const detail = vi.fn();
const mergeDrafts = vi.fn();
vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detail(...args),
    list: async () => ({ items: Object.values(drafts), total: 2, page: 1, take: 20 }),
    getPurchaseSettings: async () => ({ po_approval_enabled: false }),
}));
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: async () => ({ line_count: 2, suppliers: [] }),
    previewSupplierChange: () => new Promise(() => undefined),
    changeSupplier: vi.fn(),
}));
vi.mock("@/features/purchase/po/merge/merge.service", () => ({
    previewMerge: async (body: { drafts: { slug: string }[] }) => ({
        drafts: body.drafts.map(({ slug }) => ({ slug, label: `Draft ${slug}`, version: 1, priority_summary: null, item_count: 1, total_amount: 1000, periods: [], work_order_ids: [] })),
        differences: [], result: null, blockers: [],
    }),
    mergeDrafts: (...args: unknown[]) => mergeDrafts(...args),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 100, query: {} })),
}));

const draft = (slug: string): ResponsePurchaseOrderDTO => {
    const base = buildPurchaseOrder({ itemLines: [{ slug: "poi-a", name: "Box UK S", qty: 7000, price: 1000 }, { slug: "poi-b", name: "Box UK L", qty: 2000, price: 1500 }] });
    return { ...base, slug, status: "DRAFT", po_number: null, category: "LOCAL", currency: "IDR", version: 1, supplier: { ...base.supplier, slug: "heliconia", name: "HELICONIA" } };
};
const drafts: Record<string, ResponsePurchaseOrderDTO> = { "dpo-a": draft("dpo-a"), "dpo-b": draft("dpo-b") };

beforeEach(() => {
    mergeDrafts.mockReset();
    detail.mockReset().mockImplementation(async (slug: string) => drafts[slug]);
});

function renderPage() {
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const purchase = createRoute({ getParentRoute: () => application, path: "/purchase/po/$slug/", component: PurchaseOrderDetailPage });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([purchase])]), history: createMemoryHistory({ initialEntries: ["/purchase/po/dpo-a/"] }) });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    store.set(currentUserAtom, {
        id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", profile: { first_name: "A", last_name: null, photo: null },
        permissions: ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read", "master:charge_category:read"],
    });
    render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    return { client, router };
}
const chooseMore = async (name: string) => {
    const button = await screen.findByRole("button", { name: "Aksi lainnya" });
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name }));
    return button;
};

test("AC18: an item row opens the panel with that line only, and the close gives the focus back", async () => {
    renderPage();
    const button = await screen.findByRole("button", { name: "Ubah Supplier Box UK L" });
    fireEvent.click(button);
    const panel = within(await screen.findByRole("dialog", { name: "Ubah Supplier" }));
    expect((await panel.findByRole("checkbox", { name: /Box UK L/ })).getAttribute("aria-checked")).toBe("true");
    expect(panel.getByRole("checkbox", { name: /Box UK S/ }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(panel.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
});

test("a failed read of the PO keeps the open panel and its input", async () => {
    const { client } = renderPage();
    await chooseMore("Ubah Supplier");
    const panel = within(await screen.findByRole("dialog", { name: "Ubah Supplier" }));
    fireEvent.click(await panel.findByRole("checkbox", { name: /Box UK S/ }));
    detail.mockRejectedValue(new ApiClientError(500, "INTERNAL", { success: false, code: "INTERNAL" }));
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail("dpo-a") }); });
    expect(await screen.findByText("Gagal memuat PO.")).toBeDefined();
    // A new query: the first `panel` also answers when its element has left the page.
    expect(within(screen.getByRole("dialog", { name: "Ubah Supplier" })).getByRole("checkbox", { name: /Box UK S/ }).getAttribute("aria-checked")).toBe("false");
});

test.each([["dpo-a", "/purchase/po/dpo-a"], ["dpo-b", "/purchase/po/dpo-b"]])("AC16: a merge into %s ends on the detail %s", async (main, path) => {
    const removed = main === "dpo-a" ? "dpo-b" : "dpo-a";
    mergeDrafts.mockImplementation(async () => {
        detail.mockImplementation(async (slug: string) => {
            if (slug === removed) throw new ApiClientError(404, "NOT_FOUND", { success: false, code: "NOT_FOUND" });
            return drafts[slug];
        });
        return { main: { slug: main, version: 2, line_count: 2 }, removed: [{ slug: removed, po_label: `Draft ${removed}` }], replayed: false };
    });
    const { router } = renderPage();
    await chooseMore("Gabung Draft");
    const panel = within(await screen.findByRole("dialog", { name: "Gabung Draft" }));
    fireEvent.click(await panel.findByRole("combobox", { name: "Tambah draft" }));
    fireEvent.click(await screen.findByRole("option", { name: /Draft dpo-b/ }));
    fireEvent.click(await panel.findByRole("radio", { name: `Draft utama Draft ${main}` }));
    await waitFor(() => expect((panel.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(panel.getByRole("button", { name: "Gabungkan" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: /^Gabungkan 2 draft/ })).getByRole("button", { name: "Gabungkan" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(router.state.location.pathname.replace(/\/$/, "")).toBe(path));
    expect(await screen.findByRole("button", { name: "Aksi lainnya" })).toBeDefined();
    expect(screen.queryByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeNull();
});
