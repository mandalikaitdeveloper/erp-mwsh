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
import { saved } from "../upload/fixtures";

const clients: QueryClient[] = [];
function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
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
});

it("a BARDAT save leaves Safety Stock cache untouched", async () => {
    const { client, Wrapper } = setup();
    vi.mocked(service.execute).mockResolvedValueOnce(saved);
    const { result } = renderHook(() => useActionOutletUpload("BARDAT"), { wrapper: Wrapper });
    await act(async () => { await result.current.mutateAsync({ upload_id: "00000000-0000-4000-8000-000000000001" }); });
    expect(client.getQueryState([...SAFETY_STOCK_QUERY_ROOT, "account", "detail", { month: 11 }])?.isInvalidated).toBe(false);
});
