/** @vitest-environment jsdom */
import { describe, test, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";

const router = vi.hoisted(() => ({ searchStr: "" }));

vi.mock("@tanstack/react-router", () => ({
    getRouteApi: () => ({ useSearch: vi.fn(), useNavigate: vi.fn() }),
    useRouter: vi.fn(),
    useRouterState: ({ select }: { select: (state: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: router.searchStr } }),
}));

import { useTrackingListSearch } from "@/features/purchase/tracking/use.tracking";

const PARSED: QueryPurchaseTrackingDTO = { tab: "active", page: 1, take: 25, search: "1000" };

describe("useTrackingListSearch", () => {
    test("a hand-written ?search=1e3 on a detail route keeps the text for the link back to the list", () => {
        router.searchStr = "?search=1e3";
        const { result } = renderHook(() => useTrackingListSearch(PARSED));
        expect(result.current.search).toBe("1e3");
    });

    test("a URL without a search parameter leaves the parsed search unchanged", () => {
        router.searchStr = "?tab=history";
        const parsed: QueryPurchaseTrackingDTO = { tab: "history", page: 1, take: 25 };
        const { result } = renderHook(() => useTrackingListSearch(parsed));
        expect(result.current).toEqual(parsed);
    });
});
