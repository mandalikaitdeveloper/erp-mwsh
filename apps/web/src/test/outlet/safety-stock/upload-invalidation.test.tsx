/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
vi.mock("@/features/outlet/upload/upload.service", () => ({ preview: vi.fn(), getPreview: vi.fn(), execute: vi.fn() }));
import * as service from "@/features/outlet/upload/upload.service";
import { useActionOutletUpload } from "@/features/outlet/upload/use.upload";
import { SAFETY_STOCK_QUERY_ROOT } from "@/features/outlet/safety-stock/safety-stock.queries";
import { recipeKeys } from "@/features/forecast/recipe/recipe.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { saved } from "../upload/fixtures";

const clients: QueryClient[] = [];
function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    for (const key of [recipeKeys.all, recipeKeys.materialBom, forecastRmKeys.all]) client.setQueryData([...key, "test"], { cached: true });
    client.setQueryData(forecastKeys.list({ start_year: 2026, start_month: 12 }), { cached: true });
    client.setQueryData([...SAFETY_STOCK_QUERY_ROOT, "account", "detail", { month: 11 }], { cached: true });
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider>{children}</Provider></QueryClientProvider>;
    return { client, Wrapper };
}
afterEach(() => { cleanup(); clients.splice(0).forEach((client) => client.clear()); vi.resetAllMocks(); });

it("a successful Sales save marks Safety Stock cache stale without refetching it", async () => {
    const { client, Wrapper } = setup();
    vi.mocked(service.execute).mockResolvedValueOnce(saved);
    const { result } = renderHook(() => useActionOutletUpload("SALES"), { wrapper: Wrapper });
    await act(async () => { await result.current.mutateAsync({ upload_id: "00000000-0000-4000-8000-000000000001" }); });
    const state = client.getQueryState([...SAFETY_STOCK_QUERY_ROOT, "account", "detail", { month: 11 }]);
    expect(state?.isInvalidated).toBe(true);
    expect(state?.fetchStatus).toBe("idle");
    for (const key of [recipeKeys.all, recipeKeys.materialBom, forecastRmKeys.all]) expect(client.getQueryState([...key, "test"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(forecastKeys.list({ start_year: 2026, start_month: 12 }))?.isInvalidated).toBe(true);
});

it("a BARDAT save leaves Safety Stock cache untouched", async () => {
    const { client, Wrapper } = setup();
    vi.mocked(service.execute).mockResolvedValueOnce(saved);
    const { result } = renderHook(() => useActionOutletUpload("BARDAT"), { wrapper: Wrapper });
    await act(async () => { await result.current.mutateAsync({ upload_id: "00000000-0000-4000-8000-000000000001" }); });
    for (const key of [recipeKeys.all, recipeKeys.materialBom, forecastRmKeys.all]) expect(client.getQueryState([...key, "test"])?.isInvalidated).toBe(false);
    expect(client.getQueryState([...SAFETY_STOCK_QUERY_ROOT, "account", "detail", { month: 11 }])?.isInvalidated).toBe(false);
    expect(client.getQueryState(forecastKeys.list({ start_year: 2026, start_month: 12 }))?.isInvalidated).toBe(false);
});
