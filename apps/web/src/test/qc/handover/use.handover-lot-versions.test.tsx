/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/features/qc/handover/handover.service", () => ({ edit: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { Provider } from "jotai";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { signInWith } from "../../purchase/tracking/render-with-store";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as handoverService from "@/features/qc/handover/handover.service";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useHandoverEdit, useHandoverLotVersions } from "@/features/qc/handover/use.handover";

// Only the fields that the version lookup reads.
const incomingWith = (slug: string, lots: Array<[string, number]>) =>
    ({ slug, items: [{ lots: lots.map(([lotSlug, version]) => ({ slug: lotSlug, version })) }] }) as unknown as ResponseQCIncomingDTO;

// The app query client keeps data fresh for 15 minutes; the lookup must still see a 409 reload.
const setup = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15 * 60 * 1000 }, mutations: { retry: false } } });
    const store = signInWith(["qc:incoming:read"]);
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { wrapper, client, store };
};

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useHandoverLotVersions", () => {
    it("T40.4 reads and caches the active scope lot version", async () => {
        const { wrapper, client, store } = setup();
        const prefix = ["qc.incoming", "detail", "inc-1"];
        client.setQueryData([...prefix, "other-scope"], incomingWith("inc-1", [["lot-1", 1]]));
        const current = incomingWith("inc-1", [["lot-1", 2]]);
        vi.mocked(incomingService.detail).mockResolvedValueOnce(current);
        const { result } = renderHook(() => useHandoverLotVersions(), { wrapper });
        const versions = await act(() => result.current(["inc-1"]));
        expect([...versions]).toEqual([["lot-1", 2]]);
        expect(vi.mocked(incomingService.detail).mock.calls).toEqual([["inc-1", expect.any(Function)]]);
        expect(client.getQueryData([...prefix, authScopeFromStore(store)])).toEqual(current);
    });
    it("reads the lot versions from the Incoming detail of each row, once per Incoming", async () => {
        vi.mocked(incomingService.detail).mockImplementation(async (slug) =>
            slug === "inc-1" ? incomingWith("inc-1", [["lot-1", 2], ["lot-2", 5]]) : incomingWith("inc-2", [["lot-9", 1]]));
        const { wrapper } = setup();
        const { result } = renderHook(() => useHandoverLotVersions(), { wrapper });

        const versions = await act(async () => result.current(["inc-1", "inc-2", "inc-1"]));

        expect([...versions]).toEqual([["lot-1", 2], ["lot-2", 5], ["lot-9", 1]]);
        expect(vi.mocked(incomingService.detail).mock.calls.map(([slug]) => slug).sort()).toEqual(["inc-1", "inc-2"]);
    });

    it("gives the new lot version after a 409 on a revision reloads the lots", async () => {
        vi.mocked(incomingService.detail)
            .mockResolvedValueOnce(incomingWith("inc-1", [["lot-1", 2]]))
            .mockResolvedValueOnce(incomingWith("inc-1", [["lot-1", 3]]));
        vi.mocked(handoverService.edit).mockRejectedValueOnce(new ApiClientError(409, "Versi lot sudah berubah"));
        const { wrapper } = setup();
        const { result } = renderHook(() => ({ versions: useHandoverLotVersions(), edit: useHandoverEdit("hdo-1") }), { wrapper });

        const before = await act(async () => result.current.versions(["inc-1"]));
        await act(async () => {
            await result.current.edit.mutateAsync({ expected_version: 4, items: [{ lot_slug: "lot-1", expected_lot_version: 2, qty: 10 }] }).catch(() => undefined);
        });
        const after = await act(async () => result.current.versions(["inc-1"]));

        expect(before.get("lot-1")).toBe(2);
        expect(after.get("lot-1")).toBe(3);
    });
});
