import { describe, expect, test } from "bun:test";
import {
    ResponseItemStockLocationsSchema,
    ResponseItemStockSchema,
    ResponseItemStockSummarySchema,
} from "@erp/shared/warehouse/stock/stock/stock.schema";
import { get, tokenWith } from "./stock.fixture.js";

// The six read routes of the item stock module (api.md → Endpoints, rows GET /{T}, /{T}/summary, /{T}/locations).
// Each route needs the read key of its own type (BR30 keys, AB15): the FG key never opens an RM route and the
// reverse. The key alone opens the route (no warehouse:read), and a token without a key answers 403.

const FG = "warehouse:item-stock:fg:read";
const RM = "warehouse:item-stock:rm:read";
const BASE = "/api/app/warehouse/stock";

const ROUTES = [
    { path: `${BASE}/fg`, own: FG, other: RM, schema: ResponseItemStockSchema },
    { path: `${BASE}/fg/summary`, own: FG, other: RM, schema: ResponseItemStockSummarySchema },
    { path: `${BASE}/fg/locations`, own: FG, other: RM, schema: ResponseItemStockLocationsSchema },
    { path: `${BASE}/rm`, own: RM, other: FG, schema: ResponseItemStockSchema },
    { path: `${BASE}/rm/summary`, own: RM, other: FG, schema: ResponseItemStockSummarySchema },
    { path: `${BASE}/rm/locations`, own: RM, other: FG, schema: ResponseItemStockLocationsSchema },
] as const;

// AB1 (stock-module-refactor): the key of the Detail Gudang tab does not open the item stock screens.
const TAB_KEY = "warehouse:stock:read";

describe("AB1: the tab key warehouse:stock:read does not open the item stock routes", () => {
    for (const route of ROUTES) {
        test(`GET ${route.path} answers 403 for a token with only the tab key`, async () => {
            const res = await get(route.path, await tokenWith([TAB_KEY]));

            expect(res.status).toBe(403);
        });
    }
});

// ADR 0026, decision n: the Daftar and the Ringkasan take 1–500 with default 25. Validation answers before any read.
describe("item stock list take (ADR 0026)", () => {
    const LISTS = [
        { name: "Daftar FG", path: `${BASE}/fg`, key: FG },
        { name: "Ringkasan FG", path: `${BASE}/fg/summary`, key: FG },
        { name: "Daftar RM", path: `${BASE}/rm`, key: RM },
        { name: "Ringkasan RM", path: `${BASE}/rm/summary`, key: RM },
    ] as const;

    for (const list of LISTS) {
        describe(list.name, () => {
            test("take=500 answers 200 with take 500", async () => {
                const res = await get(`${list.path}?take=500`, await tokenWith([list.key]));

                expect(res.status).toBe(200);
                expect((await res.json()).data.take).toBe(500);
            });

            test("take=501 answers 422 VALIDATION_ERROR", async () => {
                const res = await get(`${list.path}?take=501`, await tokenWith([list.key]));

                expect(res.status).toBe(422);
                expect((await res.json()).code).toBe("VALIDATION_ERROR");
            });

            test("no take answers take 25", async () => {
                const res = await get(list.path, await tokenWith([list.key]));

                expect(res.status).toBe(200);
                expect((await res.json()).data.take).toBe(25);
            });
        });
    }
});

describe("item stock read routes: authentication and permission", () => {
    for (const route of ROUTES) {
        describe(`GET ${route.path}`, () => {
            test("401 without a token", async () => {
                const res = await get(route.path);

                expect(res.status).toBe(401);
            });

            test("403 without an item stock key", async () => {
                const res = await get(route.path, await tokenWith(["warehouse:read"]));

                expect(res.status).toBe(403);
            });

            test("403 for the key of the other item type", async () => {
                const res = await get(route.path, await tokenWith([route.other]));

                expect(res.status).toBe(403);
            });

            test("200 with its own key and a body that matches the shared schema", async () => {
                const res = await get(route.path, await tokenWith([route.own]));

                expect(res.status).toBe(200);
                expect(route.schema.safeParse((await res.json()).data).success).toBe(true);
            });
        });
    }
});
