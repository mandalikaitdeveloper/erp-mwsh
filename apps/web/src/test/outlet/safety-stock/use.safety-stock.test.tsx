// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { skipToken } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({ allowed: true, query: vi.fn((options: { queryFn?: unknown }) => options) }));
vi.mock("@tanstack/react-query", async original => ({ ...await original<typeof import("@tanstack/react-query")>(), useQuery: mocks.query }));
vi.mock("jotai", () => ({ atom: vi.fn(), useAtomValue: () => ({ id: "reader" }) }));
vi.mock("@/features/auth/auth.store", () => ({ currentUserAtom: {} }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => mocks.allowed }) }));
import { useOutletSafetyStockDetail, useOutletSafetyStockSummary } from "@/features/outlet/safety-stock/use.safety-stock";
import { normalizeSafetyStockSearch } from "@/features/outlet/safety-stock/safety-stock-state";
import { DEFAULT_SAFETY_STOCK_PREFS } from "@/features/outlet/safety-stock/safety-stock-preferences";
const query = normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS);
it("only the active tab can fetch, and read permission remains mandatory", () => {
    for (const hook of [useOutletSafetyStockDetail, useOutletSafetyStockSummary]) {
        mocks.allowed = true;
        renderHook(() => hook(query, false));
        expect(mocks.query.mock.lastCall?.[0].queryFn).toBe(skipToken);
        renderHook(() => hook(query, true));
        expect(mocks.query.mock.lastCall?.[0].queryFn).toBeTypeOf("function");
        mocks.allowed = false;
        renderHook(() => hook(query, true));
        expect(mocks.query.mock.lastCall?.[0].queryFn).toBe(skipToken);
    }
});
