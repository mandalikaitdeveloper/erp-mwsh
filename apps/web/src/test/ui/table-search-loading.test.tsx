import { describe, expect, it, vi } from "vitest";
import { Route as supplierRoute } from "@/app/(application)/suppliers";
import { Route as fragranceRoute } from "@/app/(application)/suppliers/fragrance";
import { Route as rmStockRoute } from "@/app/(application)/inventory/rm/stock";
import { Route as incomingRoute } from "@/app/(application)/qc/incoming";
import { Route as issueRoute } from "@/app/(application)/qc/issue";
import { Route as handoverRoute } from "@/app/(application)/qc/handover";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { stockQueries } from "@/features/inventory/rm/stock/stock.queries";
import { incomingQueries } from "@/features/qc/incoming/incoming.queries";
import { issueQueries } from "@/features/qc/issue/issue.queries";
import { handoverQueries } from "@/features/qc/handover/handover.queries";

const search = { search: "alpha", page: 2, take: 10 } as const;
type QueryOptions = { queryKey: readonly unknown[] };
type LoaderContext = { context: { queryClient: { query: (query: QueryOptions) => Promise<unknown> } }; deps: { search: typeof search } };
type RouteLoader = (input: LoaderContext) => unknown;

describe("searchable list route loaders", () => {
    it.each([
        ["Supplier", supplierRoute, supplierQueries.list(search)],
        ["Fragrance", fragranceRoute, fragranceQueries.list(search)],
        ["RM Stock", rmStockRoute, stockQueries.list(search as Parameters<typeof stockQueries.list>[0])],
        ["QC Incoming", incomingRoute, incomingQueries.list(search)],
        ["QC Issue", issueRoute, issueQueries.list(search)],
        ["QC Handover", handoverRoute, handoverQueries.list(search)],
    ])("starts %s prefetch without returning its promise", async (_name, route, expectedQuery) => {
        let release!: () => void;
        const deferred = new Promise<void>((resolve) => { release = resolve; });
        const query = vi.fn((_options: QueryOptions) => deferred);
        const loader = route.options.loader as unknown as RouteLoader;
        const result = loader({
            context: { queryClient: { query } },
            deps: { search },
        });

        expect(result).toBeUndefined();
        expect(query).toHaveBeenCalledOnce();
        expect(query.mock.calls[0]?.[0].queryKey).toEqual(expectedQuery.queryKey);
        release();
    });
});
