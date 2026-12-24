/** @vitest-environment jsdom */
import { beforeEach, describe, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "../../forecast/recommendation/recommendation-reads";

const service = vi.hoisted(() => ({
    createDraft: vi.fn(),
    replaceDraft: vi.fn(),
    deleteDraft: vi.fn(),
    submitPurchaseOrder: vi.fn(),
    approvePurchaseOrder: vi.fn(),
    amendPurchaseOrder: vi.fn(),
    cancelPurchaseOrder: vi.fn(),
    detail: vi.fn(),
}));
// Hook test: only the service below the hooks is mocked (FQ03).
vi.mock("@/features/purchase/po/po.service", () => service);

import { useActionPurchaseOrder, useFormPurchaseOrder } from "@/features/purchase/po/use.po";

// T18: submit, approve, and amend carry a decision key (BR13); this suite is not about the key itself.
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
const draft = { supplier_slug: "sup", po_date: "2026-11-12", items: [] };

type Writers = { form: ReturnType<typeof useFormPurchaseOrder>; action: ReturnType<typeof useActionPurchaseOrder> };

// Each PO lifecycle writer changes a blocker (DRAFT_PO_OPEN, PO_PENDING_APPROVAL, PO_OPEN_QTY), the totals, or the history of a unit (BR16, BR22).
const writers: Array<{ name: string; send: typeof service.createDraft; answer: unknown; run: (writers: Writers) => Promise<unknown> }> = [
    { name: "draft create", send: service.createDraft, answer: { slug: "po-new" }, run: ({ form }) => form.create.mutateAsync(draft) },
    {
        name: "draft replace",
        send: service.replaceDraft,
        answer: { slug: "po-a", version: 2 },
        run: ({ form }) => form.replace.mutateAsync({ slug: "po-a", body: { ...draft, expected_version: 1 } }),
    },
    {
        name: "draft delete",
        send: service.deleteDraft,
        answer: { deleted_slug: "po-a", matched_version: 1 },
        run: ({ form }) => form.remove.mutateAsync({ slug: "po-a", expected_version: 1 }),
    },
    {
        name: "submit",
        send: service.submitPurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.submit.mutateAsync({ slug: "po-a", body: { expected_version: 1, idempotency_key: KEY } }),
    },
    {
        name: "approve",
        send: service.approvePurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.approve.mutateAsync({ slug: "po-a", body: { expected_version: 2, expected_exchange_rate_history_id: "s1", idempotency_key: KEY } }),
    },
    {
        name: "amend",
        send: service.amendPurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.amend.mutateAsync({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui", idempotency_key: KEY } }),
    },
    {
        name: "cancel",
        send: service.cancelPurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.cancel.mutateAsync({ slug: "po-a", body: { expected_version: 1, reason: "Batalkan", cancellations: [] } }),
    },
];

function mount() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const { result } = renderHook((): Writers => ({ form: useFormPurchaseOrder(), action: useActionPurchaseOrder() }), { wrapper });
    return { client, result };
}

beforeEach(() => {
    for (const mock of Object.values(service)) mock.mockReset();
});

describe("Recommendation reads after a PO lifecycle writer (T20)", () => {
    test.each(writers)("$name fetches the stage, blockers, totals, and history again", async ({ send, answer, run }) => {
        const { client, result } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        send.mockResolvedValueOnce(answer);

        await act(async () => { await run(result.current); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    test.each(writers)("a refused $name fetches no Recommendation read again", async ({ send, run }) => {
        const { client, result } = mount();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        send.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));

        await act(async () => { await run(result.current).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});
