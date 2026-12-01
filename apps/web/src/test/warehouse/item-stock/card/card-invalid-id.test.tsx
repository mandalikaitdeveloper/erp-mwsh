/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponseItemStockCardSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

// The screen runs with the real hook, query factory, and service. Only `apiFetch` is fake, so the test counts the
// requests that leave the page (F1: a route id that is not a GUID never reaches the API).
const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<object>()), apiFetch: api.apiFetch }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    Link: (await import("./link-mock")).MockLink,
}));

import { currentUserAtom } from "@/features/auth/auth.store";
import { KartuStokScreen } from "@/features/warehouse/item-stock/card/components/card-screen";
import { validateItemStockCardSearch } from "@/features/warehouse/item-stock/card/card-state";

const ITEM_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";
const answer = ResponseItemStockCardSchema.parse({
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor" },
    locations: [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }],
    location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 10, in_qty: 5, out_qty: 0, closing_qty: 15 },
    items: [],
    total: 0,
    page: 1,
    take: 25,
});

const clients: QueryClient[] = [];
function renderScreen(itemId: string) {
    const store = createStore();
    store.set(currentUserAtom, {
        id: "u1",
        email: "reader@test.local",
        role: "staff",
        status: "ACTIVE" as const,
        permissions: ["warehouse:item-stock:fg:read"],
        is_system: false,
        profile: { first_name: "Reader", last_name: null, photo: null },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </Provider>
    );
    return render(
        <KartuStokScreen type="fg" itemId={itemId} search={validateItemStockCardSearch({})} onSearchChange={() => undefined} />,
        { wrapper: Wrapper },
    );
}

beforeEach(() => {
    // The page reads the current month for its default range (L183).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T03:00:00.000Z"));
    api.apiFetch.mockResolvedValue(answer);
});
afterEach(() => {
    cleanup();
    clients.splice(0).forEach((client) => client.clear());
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe("Kartu Stok route id (F1)", () => {
    it("shows Item tidak ditemukan with the back link and sends no request for an id that is not a GUID", async () => {
        renderScreen("bukan-guid");

        expect(await screen.findByText("Item tidak ditemukan.")).toBeTruthy();
        expect(screen.getByRole("link", { name: /Kembali ke Stok Finish Goods/ }).getAttribute("href")).toContain("/warehouse/item-stock/fg");
        expect(api.apiFetch.mock.calls).toEqual([]);
    });

    it("reads the card once for a GUID id", async () => {
        renderScreen(ITEM_ID);

        await waitFor(() => expect(screen.getByText("GOR-30 · Gor")).toBeTruthy());
        expect(api.apiFetch.mock.calls).toHaveLength(1);
        expect(api.apiFetch.mock.calls[0]?.[0]).toBe(`/warehouse/item-stock/fg/${ITEM_ID}/card`);
    });
});
