/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({
    getRm: vi.fn(),
}));

import * as signOffService from "@/features/forecast/rm/sign-off/sign-off.service";
import { useRmSignOff } from "@/features/forecast/rm/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { wrapper };
}

const FINGERPRINT = "b".repeat(64);
const view: ResponseSignOffDTO = {
    status: "UNSIGNED",
    fingerprint: FINGERPRINT,
    signer_name: null,
    signer_email: null,
    signature_url: null,
    signed_at: null,
    approvers: [],
    ...WORKFLOW_FIELDS,
};
const rmQuery = { group: "FFO" as const, month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

// T30 (D13, BR14): the approver sign and revoke hooks of the candidates page are gone with it; only the read stays.
describe("RM sign-off read hook", () => {
    it("reads the RM view with the params", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useRmSignOff(rmQuery), { wrapper });

        await waitFor(() => expect(result.current.data?.status).toBe("UNSIGNED"));
        expect(vi.mocked(signOffService.getRm).mock.calls).toEqual([[rmQuery]]);
    });

    it("does not read without params (master RM has no panel)", async () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRmSignOff(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.getRm)).not.toHaveBeenCalled();
    });
});
