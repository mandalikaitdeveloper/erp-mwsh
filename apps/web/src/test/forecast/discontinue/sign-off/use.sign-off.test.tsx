/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({
    getDiscontinue: vi.fn(), signDiscontinueApprover: vi.fn(), revokeDiscontinueApprover: vi.fn(),
}));

import * as signOffService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import { useDiscontinueSignOff } from "@/features/forecast/discontinue/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

// T29 (D13): the maker sign and revoke hooks are gone. The approver hooks stay for the candidates page until T30;
// `use.approver-sign-off.test.tsx` covers them.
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
const period = { month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

describe("Discontinue sign-off read hook", () => {
    it("reads the Discontinue view with the period", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getDiscontinue).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useDiscontinueSignOff(period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(view));
        expect(vi.mocked(signOffService.getDiscontinue).mock.calls).toEqual([[period]]);
    });

    it("does not read without a period", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useDiscontinueSignOff(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.getDiscontinue)).not.toHaveBeenCalled();
    });
});
