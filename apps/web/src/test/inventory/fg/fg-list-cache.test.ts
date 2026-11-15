import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { updateFGListRows } from "@/features/inventory/fg/fg-list-cache";
import { INVENTORY_FG_KEY, inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { fgGroupingFixture } from "./fg-grouping-fixture";

test("patches affected cached pages and preserves their filters and server totals", () => {
    const client = new QueryClient();
    const product = fgGroupingFixture();
    const secondProduct = { ...product, sku: "FG-B", slug: "fg-b" };
    const otherProduct = { ...product, sku: "FG-C", slug: "fg-c" };
    const page1 = inventoryFgQueries.list({ page: 1, take: 2 }).queryKey;
    const page2 = inventoryFgQueries.list({ page: 2, take: 2 }).queryKey;
    const active = inventoryFgQueries.list({ status: "ACTIVE", take: 2 }).queryKey;
    const nonOthers = inventoryFgQueries.list({ is_others: false, take: 2 }).queryKey;
    const trash = inventoryFgQueries.list({ trash: true, take: 2 }).queryKey;
    const malformed = [INVENTORY_FG_KEY, { status: "invalid" }];
    const detail = inventoryFgQueries.detail(product.slug).queryKey;

    const firstPage = { items: [product, otherProduct], page: 1, take: 2, total: 3 };
    const secondPage = { items: [secondProduct], page: 2, take: 2, total: 3 };
    const trashPage = { ...firstPage, items: [{ ...product, deleted_at: new Date("2026-10-08") }], total: 1 };
    for (const key of [page1, active, nonOthers, malformed]) client.setQueryData(key, firstPage);
    client.setQueryData(page2, secondPage);
    client.setQueryData(trash, trashPage);
    client.setQueryData(detail, product);

    const changes = { status: "NEW_LAUNCHING", is_others: true } as const;
    updateFGListRows(client, [product.slug, secondProduct.slug], changes);

    expect(client.getQueryData(page1)).toEqual({
        ...firstPage,
        items: [{ ...product, ...changes }, otherProduct],
    });
    expect(client.getQueryData(page2)).toEqual({
        ...secondPage,
        items: [{ ...secondProduct, ...changes }],
    });
    for (const key of [active, nonOthers]) {
        expect(client.getQueryData(key)).toEqual({ ...firstPage, items: [otherProduct] });
    }
    expect(client.getQueryData(trash)).toEqual(trashPage);
    expect(client.getQueryData(malformed)).toEqual(firstPage);
    expect(client.getQueryData(detail)).toEqual(product);
});
