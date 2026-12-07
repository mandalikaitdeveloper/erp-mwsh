// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

import { Route as FgListRoute } from "@/app/(application)/inventory/fg/index";
import { Route as FgStockRoute } from "@/app/(application)/inventory/fg/stock/index";
import { Route as FgStockSummaryRoute } from "@/app/(application)/inventory/fg/stock/summary/index";
import { Route as ChannelsRoute } from "@/app/(application)/inventory/issuance/channels/index";
import { Route as FgRekapRoute } from "@/app/(application)/inventory/issuance/fg/rekap/index";
import { Route as RmListRoute } from "@/app/(application)/inventory/rm/index";
import { Route as RmStockSummaryRoute } from "@/app/(application)/inventory/rm/stock/summary/index";

import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { stockQueries as fgStockQueries } from "@/features/inventory/fg/stock/stock.queries";
import { channelQueries } from "@/features/inventory/issuance/channel/channel.queries";
import { issuanceQueries } from "@/features/inventory/issuance/fg/issuance.queries";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { stockQueries as rmStockQueries } from "@/features/inventory/rm/stock/stock.queries";

const NOW = new Date("2026-10-15T00:00:00Z");

interface LoaderRoute {
    options: {
        validateSearch?: unknown;
        loader?: unknown;
        pendingComponent?: unknown;
    };
}

function parseSearch(route: LoaderRoute): unknown {
    const validate = route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected a validateSearch function");
    return validate({});
}

// The loader reads only `context.queryClient` and `deps.search`; the rest of the router context is not built here.
function runLoader(route: LoaderRoute, queryClient: QueryClient, search: unknown): unknown {
    const loader = route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected a loader function");
    return loader({ context: { queryClient }, deps: { search } });
}

// Each case: a list query that never resolves must not hold the loader (BR1, BR4), and the loader
// must start the same key the table hook reads (D5 key table), fetching only when the cache is empty.
const CASES: Array<{
    name: string;
    route: LoaderRoute;
    key: (search: never) => readonly unknown[];
}> = [
    { name: "inventory FG list (9)", route: FgListRoute, key: (s) => inventoryFgQueries.list(s).queryKey },
    { name: "FG stock list (10)", route: FgStockRoute, key: (s) => fgStockQueries.list(s).queryKey },
    { name: "FG stock summary (11)", route: FgStockSummaryRoute, key: (s) => fgStockQueries.summary(s).queryKey },
    { name: "issuance channels (12)", route: ChannelsRoute, key: (s) => channelQueries.list(s).queryKey },
    { name: "FG issuance rekap (13)", route: FgRekapRoute, key: (s) => issuanceQueries.rekap(s).queryKey },
    { name: "inventory RM list (16)", route: RmListRoute, key: (s) => inventoryRmQueries.list(s).queryKey },
    { name: "RM stock summary (17)", route: RmStockSummaryRoute, key: (s) => rmStockQueries.summary(s).queryKey },
];

describe("inventory list loaders start the list and return at once (BR1, BR4)", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    for (const { name, route, key } of CASES) {
        test(`${name}: the loader does not wait for a pending list query`, async () => {
            const queryClient = recordingQueryClient();
            const search = parseSearch(route);

            const outcome = await loaderOutcome(() => runLoader(route, queryClient, search));

            expect(outcome).toBe("resolved");
            expect(queryClient.queries).toHaveLength(1);
            expect(queryClient.queries[0]?.queryKey).toEqual(key(search as never));
            expect(queryClient.queries[0]?.staleTime).toBe("static");
        });

        test(`${name}: the loader returns nothing and keeps no dead pendingComponent`, () => {
            const queryClient = recordingQueryClient();

            expect(runLoader(route, queryClient, parseSearch(route))).toBeUndefined();
            expect(route.options.pendingComponent).toBeUndefined();
        });
    }
});
