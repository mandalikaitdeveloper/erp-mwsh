/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
}));

import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingList } from "@/features/qc/incoming/use.incoming";
import { setupQueryClient } from "../qc.render";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

// The issue and handover dialogs search Incoming documents only while they are open.
describe("useIncomingList enabled flag", () => {
    it("sends no request while disabled", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingList({ search: "QCI" }, false), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(incomingService.list).not.toHaveBeenCalled();
        expect(result.current.fetchStatus).toBe("idle");
    });

    it("fetches when enabled, and enabled is the default", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useIncomingList({ search: "QCI" }), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(incomingService.list).toHaveBeenCalledWith({ search: "QCI" });
    });
});
