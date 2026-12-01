/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ItemStockSkuLink } from "@/features/warehouse/item-stock/stock/components/stock-columns";

// The SKU link is the typed router Link: the real router builds its href and navigates on a click (no full page load).
function renderLink(link: ReactNode) {
    const router = createRouter({
        routeTree: createRootRoute({ component: () => <div>{link}</div> }),
        history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    render(<RouterProvider router={router} />);
    return router;
}

afterEach(cleanup);

describe("ItemStockSkuLink: the typed link to the Kartu Stok (AC19)", () => {
    it("builds the FG path from the item id", async () => {
        renderLink(<ItemStockSkuLink type="fg" itemId="6f9619ff-8b86-4d11-b42d-00c04fc964ff" sku="GOR-30" />);

        const link = await screen.findByRole("link", { name: "GOR-30" });
        expect(link.getAttribute("href")).toBe("/warehouse/item-stock/fg/6f9619ff-8b86-4d11-b42d-00c04fc964ff/kartu-stok");
    });

    it("builds the RM path for an RM item", async () => {
        renderLink(<ItemStockSkuLink type="rm" itemId="id-1" sku="RM-001" />);

        expect((await screen.findByRole("link", { name: "RM-001" })).getAttribute("href")).toBe("/warehouse/item-stock/rm/id-1/kartu-stok");
    });

    it("encodes an item id that holds a slash, so the id stays one path segment", async () => {
        renderLink(<ItemStockSkuLink type="fg" itemId="a/b" sku="X" />);

        expect((await screen.findByRole("link", { name: "X" })).getAttribute("href")).toBe("/warehouse/item-stock/fg/a%2Fb/kartu-stok");
    });

    it("adds the Warehouse to the URL when the link names one (tab Stok)", async () => {
        renderLink(<ItemStockSkuLink type="fg" itemId="id-1" sku="GOR-30" locationSlug="gfg-sby" />);

        expect((await screen.findByRole("link", { name: "GOR-30" })).getAttribute("href"))
            .toBe("/warehouse/item-stock/fg/id-1/kartu-stok?location_slug=gfg-sby");
    });

    it("navigates inside the app on a click", async () => {
        const router = renderLink(<ItemStockSkuLink type="fg" itemId="id-1" sku="GOR-30" />);

        fireEvent.click(await screen.findByRole("link", { name: "GOR-30" }));

        await waitFor(() => expect(router.state.location.pathname).toBe("/warehouse/item-stock/fg/id-1/kartu-stok"));
    });

    it("shows the SKU as a bold link", async () => {
        renderLink(<ItemStockSkuLink type="fg" itemId="id-1" sku="GOR-30" />);

        expect((await screen.findByRole("link", { name: "GOR-30" })).className).toContain("font-bold");
    });
});
