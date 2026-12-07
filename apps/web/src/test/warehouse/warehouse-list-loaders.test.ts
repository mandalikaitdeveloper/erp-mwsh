import { describe, expect, it } from "vitest";
import { QueryStockOpnameSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Route as WarehouseRoute } from "@/app/(application)/warehouse/index";
import { Route as StockOpnameRoute } from "@/app/(application)/warehouse/stock-opname/index";
import { parseWarehouseListSearch } from "@/features/warehouse/use.warehouse";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { stockOpnameQueries } from "@/features/warehouse/stock-opname/stock-opname.queries";
import { parseListSearch } from "@/lib/list-search";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

type LoaderRoute = { options: { loader?: unknown; pendingComponent?: unknown; errorComponent?: unknown } };

function loaderOf(route: LoaderRoute): (input: unknown) => unknown {
    const loader = route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected a loader function");
    return loader as (input: unknown) => unknown;
}

describe("warehouse list route loaders do not wait for their list (BR1)", () => {
    it("warehouse list starts the list query and returns at once", async () => {
        const search = parseWarehouseListSearch({ search: "gudang", page: 2 });
        const queryClient = recordingQueryClient();
        const run = () => loaderOf(WarehouseRoute as LoaderRoute)({ context: { queryClient }, deps: { search } });
        expect(await loaderOutcome(run)).toBe("resolved");
        expect(queryClient.queries.map((entry) => entry.queryKey)).toEqual([warehouseQueries.list(search).queryKey]);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("stock opname list starts the list query and returns at once", async () => {
        const search = parseListSearch(QueryStockOpnameSchema, { search: "so-1", page: 3 });
        const queryClient = recordingQueryClient();
        const run = () => loaderOf(StockOpnameRoute as LoaderRoute)({ context: { queryClient }, deps: { search } });
        expect(await loaderOutcome(run)).toBe("resolved");
        expect(queryClient.queries.map((entry) => entry.queryKey)).toEqual([stockOpnameQueries.list(search).queryKey]);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("stock opname has no dead pendingComponent (D4)", () => {
        expect((StockOpnameRoute as LoaderRoute).options.pendingComponent).toBeUndefined();
        expect((WarehouseRoute as LoaderRoute).options.pendingComponent).toBeUndefined();
    });
});
