/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/me/act-as/act-as.service", () => ({
    status: vi.fn(),
    listTargets: vi.fn(),
    startSession: vi.fn(),
    resumeSession: vi.fn(),
    endSession: vi.fn(),
}));

import * as actAsService from "@/features/me/act-as/act-as.service";
import { ACT_AS_KEY } from "@/features/me/act-as/act-as.queries";
import { useActAsStatus, useActAsTargets, useActionActAs } from "@/features/me/act-as/use.act-as";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

const TARGET = { id: "7b0b8f0e-6f43-4a53-9d0a-1f2f4a1f0c11", email: "sari@example.test", name: "Sari" };
const SESSION = {
    tokens: { accessToken: "act-token", accessTokenExpiresIn: 3600 },
    started_at: new Date("2026-11-17T09:00:00.000Z"),
    expires_at: new Date("2026-11-17T10:00:00.000Z"),
    target: TARGET,
};

afterEach(() => vi.clearAllMocks());

describe("act-as READ hooks", () => {
    it("reads the status", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(actAsService.status).mockResolvedValueOnce({ can_start: true, session: null });

        const { result } = renderHook(() => useActAsStatus(), { wrapper });

        await waitFor(() => expect(result.current.data?.can_start).toBe(true));
        expect(actAsService.status).toHaveBeenCalledTimes(1);
    });

    it("does not read the status when disabled", () => {
        const { wrapper } = makeWrapper();

        renderHook(() => useActAsStatus(false), { wrapper });

        expect(actAsService.status).not.toHaveBeenCalled();
    });

    it("reads the targets with the params", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(actAsService.listTargets).mockResolvedValueOnce({
            items: [{ ...TARGET, role_name: "Staff", division_name: "Gudang" }],
            total: 1,
            page: 1,
            take: 20,
            query: { page: 1, take: 20 },
        });

        const { result } = renderHook(() => useActAsTargets({ page: 1, take: 20 }), { wrapper });

        await waitFor(() => expect(result.current.data?.items).toHaveLength(1));
        expect(actAsService.listTargets).toHaveBeenCalledWith({ page: 1, take: 20 });
    });

    it("does not read the targets when disabled", () => {
        const { wrapper } = makeWrapper();

        renderHook(() => useActAsTargets({ page: 1, take: 20 }, false), { wrapper });

        expect(actAsService.listTargets).not.toHaveBeenCalled();
    });
});

describe("useActionActAs", () => {
    it("start sends the target and invalidates the feature root", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(actAsService.startSession).mockResolvedValueOnce(SESSION);

        const { result } = renderHook(() => useActionActAs(), { wrapper });
        result.current.start.mutate({ target_account_id: TARGET.id });

        await waitFor(() => expect(result.current.start.isSuccess).toBe(true));
        expect(actAsService.startSession).toHaveBeenCalledWith({ target_account_id: TARGET.id });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ACT_AS_KEY], type: "all" });
    });

    it("resume returns the new token", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(actAsService.resumeSession).mockResolvedValueOnce(SESSION);

        const { result } = renderHook(() => useActionActAs(), { wrapper });
        result.current.resume.mutate();

        await waitFor(() => expect(result.current.resume.data?.tokens.accessToken).toBe("act-token"));
    });

    it("end invalidates the feature root", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(actAsService.endSession).mockResolvedValueOnce({ ended: true });

        const { result } = renderHook(() => useActionActAs(), { wrapper });
        result.current.end.mutate();

        await waitFor(() => expect(result.current.end.isSuccess).toBe(true));
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [ACT_AS_KEY], type: "all" });
    });
});
