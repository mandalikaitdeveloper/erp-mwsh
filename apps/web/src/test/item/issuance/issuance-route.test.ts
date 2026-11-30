// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryItemIssuanceRekapDTO } from "@erp/shared/item/issuance/issuance.schema";
import { ApiClientError } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { CatatPanelSearch } from "@/features/item/issuance/issuance-search";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

// T13 (BR14, BR20, AC22, AC28, frontend-auth Checklist C): the guard of each item issuance route, and the search
// each route hands to its screen. The route guard is UX only; the API answers 403 (AC22).
let meUser: AuthUser;
vi.mock("@/features/auth/auth.queries", () => ({
    authQueries: { me: (token: string) => ({ queryKey: ["auth", "me", token], queryFn: () => Promise.resolve({ account: meUser }) }) },
}));
vi.mock("@/features/auth/auth.service", () => ({
    refresh: vi.fn(() => Promise.reject(new ApiClientError(401, "No session"))),
    logout: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })) };
});

import { routeTree } from "@/routeTree.gen";
import {
    closeCatatSearch, openCatatSearch, validateIssuanceListSearch, validateIssuanceRekapSearch,
} from "@/features/item/issuance/issuance-search";

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";
const P = PERMISSIONS.item;
type RekapSearch = QueryItemIssuanceRekapDTO & CatatPanelSearch;

const user = (permissions: string[], isSystem = false): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    is_system: isSystem,
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

async function loadRoute(url: string, account: AuthUser) {
    meUser = account;
    const store = createStore();
    store.set(accessTokenAtom, "session-token");
    store.set(currentUserAtom, account);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient, store },
    });
    await router.load();
    const leaf = router.state.matches.at(-1);
    return { router, leaf };
}

const searchOf = (leaf: { search: unknown } | undefined): Record<string, unknown> => (leaf?.search ?? {}) as Record<string, unknown>;

beforeEach(() => {
    // The default rekap month is the latest closed period: the month before "now" (L183).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-27T03:00:00.000Z"));
});
afterEach(() => vi.useRealTimers());

type Case = { type: "fg" | "rm"; read: string; write: string; lock: string };
const CASES: Case[] = [
    { type: "fg", read: P.fgIssuanceRead, write: P.fgIssuanceWrite, lock: P.fgIssuanceLock },
    { type: "rm", read: P.rmIssuanceRead, write: P.rmIssuanceWrite, lock: P.rmIssuanceLock },
];

describe.each(CASES)("$type item issuance route guards", ({ type, read, write, lock }) => {
    const listId = `/(application)/item/issuance/${type}/`;
    const rekapId = `/(application)/item/issuance/${type}/rekap`;

    it("opens the list and the rekap with :read", async () => {
        expect((await loadRoute(`/item/issuance/${type}`, user([read]))).leaf?.routeId).toBe(listId);
        expect((await loadRoute(`/item/issuance/${type}/rekap`, user([read]))).leaf?.routeId).toBe(rekapId);
    });

    it("redirects the list and the rekap without :read, also with :write only", async () => {
        for (const permissions of [[], [write, lock]]) {
            expect((await loadRoute(`/item/issuance/${type}`, user(permissions))).leaf?.routeId).not.toBe(listId);
            expect((await loadRoute(`/item/issuance/${type}/rekap`, user(permissions))).leaf?.routeId).not.toBe(rekapId);
        }
    });

    it("lets is_system pass the list and the rekap", async () => {
        const system = user([], true);
        expect((await loadRoute(`/item/issuance/${type}`, system)).leaf?.routeId).toBe(listId);
        expect((await loadRoute(`/item/issuance/${type}/rekap`, system)).leaf?.routeId).toBe(rekapId);
    });
});

describe("item issuance keys never cross the type (BR14, AC22)", () => {
    it("redirects the FG list for a user with the RM read key only", async () => {
        const { leaf } = await loadRoute("/item/issuance/fg", user([P.rmIssuanceRead]));
        expect(leaf?.routeId).not.toBe("/(application)/item/issuance/fg/");
    });

    it("redirects the RM list for a user with the FG read key only", async () => {
        const { leaf } = await loadRoute("/item/issuance/rm", user([P.fgIssuanceRead]));
        expect(leaf?.routeId).not.toBe("/(application)/item/issuance/rm/");
    });
});

describe("item issuance list search (BR20)", () => {
    it("falls back to page 1 and the default take for ?page=abc&take=abc", async () => {
        const { leaf } = await loadRoute("/item/issuance/fg?page=abc&take=abc", user([P.fgIssuanceRead]));

        expect(searchOf(leaf)).toMatchObject({ page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });
    });

    it("keeps a valid filter and drops an invalid period, so the server default range applies", async () => {
        const { leaf } = await loadRoute(
            "/item/issuance/rm?search=alk&channel_code=SHP&start_year=2026&start_month=13&page=2",
            user([P.rmIssuanceRead]),
        );

        expect(searchOf(leaf)).toMatchObject({ search: "alk", channel_code: "SHP", page: 2 });
        expect(searchOf(leaf).start_month).toBeUndefined();
    });

    it("reads a number-like search text back as text", async () => {
        const { leaf } = await loadRoute("/item/issuance/fg?search=123", user([P.fgIssuanceRead]));

        expect(searchOf(leaf).search).toBe("123");
    });

    it("falls back to the default sort for an invalid sort", async () => {
        const { leaf } = await loadRoute("/item/issuance/fg?sortBy=bogus&sortOrder=up", user([P.fgIssuanceRead]));

        expect(searchOf(leaf)).toMatchObject({ sortBy: "total_qty", sortOrder: "desc" });
    });

    it("drops an unknown key in the validator (the router still merges the raw parent search)", () => {
        expect(validateIssuanceListSearch({ foo: "bar", page: "2" })).not.toHaveProperty("foo");
        expect(validateIssuanceRekapSearch({ foo: "bar" })).not.toHaveProperty("foo");
    });
});

describe("item issuance rekap search (BR20, AC28)", () => {
    it("opens page 1 for ?page=abc and defaults to the latest closed period", async () => {
        const { leaf } = await loadRoute("/item/issuance/fg/rekap?page=abc", user([P.fgIssuanceRead]));

        expect(searchOf(leaf)).toMatchObject({ page: 1, take: 25, year: 2026, month: 10 });
    });

    it("keeps a valid month and page, and falls back for an invalid month", async () => {
        const valid = await loadRoute("/item/issuance/rm/rekap?year=2026&month=9&page=2", user([P.rmIssuanceRead]));
        const invalid = await loadRoute("/item/issuance/rm/rekap?year=2026&month=13", user([P.rmIssuanceRead]));

        expect(searchOf(valid.leaf)).toMatchObject({ year: 2026, month: 9, page: 2 });
        expect(searchOf(invalid.leaf)).toMatchObject({ year: 2026, month: 10 });
    });
});

describe("item issuance Catat panel (BR12, AC33)", () => {
    it("AC33: the old /catat URL no longer matches a route", async () => {
        for (const type of ["fg", "rm"] as const) {
            const { router } = await loadRoute(`/item/issuance/${type}/catat?item_id=${ITEM_ID}`, user([P.fgIssuanceWrite, P.rmIssuanceWrite]));
            expect(router.state.matches.map((match) => match.routeId)).not.toContain(`/(application)/item/issuance/${type}/catat`);
        }
    });

    it("keeps the rekap period when the Catat panel opens and closes", async () => {
        const { router } = await loadRoute("/item/issuance/fg/rekap?year=2026&month=9", user([P.fgIssuanceRead]));

        const open = openCatatSearch({ itemId: ITEM_ID, period: { year: 2026, month: 9 } });
        // reason: the untyped test router passes the search as a record; the route's own updater receives the rekap search.
        await router.navigate({ to: "/item/issuance/fg/rekap", search: (prev) => open(prev as unknown as RekapSearch) });
        expect(router.state.location.search).toMatchObject({ panel: "catat", catat_item_id: ITEM_ID, year: 2026, month: 9 });

        await router.navigate({ to: "/item/issuance/fg/rekap", search: (prev) => closeCatatSearch(prev as unknown as RekapSearch) });
        expect(router.state.location.search).toMatchObject({ year: 2026, month: 9 });
        expect((router.state.location.search as Record<string, unknown>).panel).toBeUndefined();
    });
});

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";
const IMPORT_CASES = [
    { type: "fg", read: P.fgIssuanceRead, write: P.fgIssuanceWrite, importKey: P.fgIssuanceImport, other: P.rmIssuanceImport },
    { type: "rm", read: P.rmIssuanceRead, write: P.rmIssuanceWrite, importKey: P.rmIssuanceImport, other: P.fgIssuanceImport },
] as const;

describe.each(IMPORT_CASES)("$type item issuance import route guard (BR14, BR8)", ({ type, read, write, importKey, other }) => {
    const importId = `/(application)/item/issuance/${type}/import`;

    it("opens the import page with :import", async () => {
        expect((await loadRoute(`/item/issuance/${type}/import`, user([importKey]))).leaf?.routeId).toBe(importId);
    });

    it("redirects with :read only, with :write only, and with the key of the other type", async () => {
        for (const permissions of [[], [read], [write], [other]]) {
            expect((await loadRoute(`/item/issuance/${type}/import`, user(permissions))).leaf?.routeId).not.toBe(importId);
        }
    });

    it("lets is_system pass", async () => {
        expect((await loadRoute(`/item/issuance/${type}/import`, user([], true))).leaf?.routeId).toBe(importId);
    });

    it("keeps a valid import_id and drops an invalid one", async () => {
        const valid = await loadRoute(`/item/issuance/${type}/import?import_id=${IMPORT_ID}`, user([importKey]));
        const invalid = await loadRoute(`/item/issuance/${type}/import?import_id=abc`, user([importKey]));

        expect(searchOf(valid.leaf).import_id).toBe(IMPORT_ID);
        expect(searchOf(invalid.leaf).import_id).toBeUndefined();
    });
});
