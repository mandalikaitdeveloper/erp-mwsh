/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

vi.mock("@/features/prodev/sign-off/sign-off.service", () => ({
    get: vi.fn(), signApprover: vi.fn(), revokeApprover: vi.fn(),
}));

import * as signOffService from "@/features/prodev/sign-off/sign-off.service";
import { useProdevSignOff } from "@/features/prodev/sign-off/use.sign-off";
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

const FINGERPRINT = "d".repeat(64);
const period = { month: 11, year: 2026 };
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

afterEach(() => vi.resetAllMocks());

describe("useProdevSignOff", () => {
    it("reads the view with the id and the period", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.get).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useProdevSignOff("12", period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(view));
        expect(vi.mocked(signOffService.get).mock.calls).toEqual([["12", period]]);
    });

    it("does not read without a period", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useProdevSignOff("12", null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.get)).not.toHaveBeenCalled();
    });
});
