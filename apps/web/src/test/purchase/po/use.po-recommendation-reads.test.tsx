/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
    RECOMMENDATION_READS_INVALIDATIONS,
} from "@/test/forecast/recommendation/recommendation-reads";

const service = vi.hoisted(() => ({
    createDraft: vi.fn(),
    replaceDraft: vi.fn(),
    deleteDraft: vi.fn(),
    submitPurchaseOrder: vi.fn(),
    approvePurchaseOrder: vi.fn(),
    amendPurchaseOrder: vi.fn(),
    detail: vi.fn(),
    bulkSubmit: vi.fn(),
}));
// Hook test: only the service below the hooks is mocked (FQ03).
vi.mock("@/features/purchase/po/po.service", () => service);

import { useActionPurchaseOrder, useFormPurchaseOrder } from "@/features/purchase/po/use.po";
import { useActionPoDeleteDraft } from "@/features/purchase/po/use.po-delete-draft";
import { useActionBulkSubmitPurchaseOrders, useActionPoBulkSubmit } from "@/features/purchase/po/use.po-bulk-submit";

// T18: submit, approve, and amend carry a decision key (BR13); this suite is not about the key itself.
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
const draft = { supplier_slug: "sup", po_date: "2026-11-12", items: [] };

type Writers = {
    form: ReturnType<typeof useFormPurchaseOrder>;
    action: ReturnType<typeof useActionPurchaseOrder>;
    deleteDraft: ReturnType<typeof useActionPoDeleteDraft>;
    bulk: ReturnType<typeof useActionBulkSubmitPurchaseOrders>;
    bulkOutcome: ReturnType<typeof useActionPoBulkSubmit>;
};

// The old list of `invalidatePurchaseAndForecast` with its options (S2-R1-F6), plus the Recommendation reads only: the
// Kandidat WO root keeps its own call, so no key is invalidated twice (S2-R1-F4).
const PURCHASE_AND_FORECAST = [
    [{ queryKey: ["purchase-po"], type: "all" }],
    [{ queryKey: ["purchase-po-candidates"], type: "all" }],
    [{ queryKey: ["forecast-rm"], type: "all" }],
    [{ queryKey: ["forecast-rm", "workorders"], type: "all" }],
    ...RECOMMENDATION_READS_INVALIDATIONS,
];
const DETAIL_A = [{ queryKey: ["purchase-po", "detail", "po-a"] }];
const PREVIEW_A = [{ queryKey: ["purchase-po", "approval-preview", "po-a"] }];

// Each PO lifecycle writer changes a blocker (DRAFT_PO_OPEN, PO_PENDING_APPROVAL, PO_OPEN_QTY), the totals, or the history of a unit (BR16, BR22).
type Writer = {
    name: string;
    send: typeof service.createDraft;
    answer: unknown;
    run: (writers: Writers) => Promise<unknown>;
    /** The exact invalidateQueries calls after a success and after a 422 refusal. */
    saved: unknown[];
    refused: unknown[];
};
const writers: Writer[] = [
    { name: "draft create", send: service.createDraft, answer: { slug: "po-new" }, run: ({ form }) => form.create.mutateAsync(draft), saved: PURCHASE_AND_FORECAST, refused: [] },
    {
        name: "draft replace",
        send: service.replaceDraft,
        answer: { slug: "po-a", version: 2 },
        run: ({ form }) => form.replace.mutateAsync({ slug: "po-a", body: { ...draft, expected_version: 1 } }),
        saved: [DETAIL_A, ...PURCHASE_AND_FORECAST],
        refused: [],
    },
    {
        name: "bulk submit (BR12)",
        send: service.bulkSubmit,
        answer: { results: [], submitted_count: 0, published_count: 0, failed_count: 0, replayed: false },
        run: ({ bulk }) => bulk.mutateAsync({ items: [{ slug: "po-a", expected_version: 1 }], expected_policy_revision: "persisted:1" }),
        saved: PURCHASE_AND_FORECAST,
        refused: [],
    },
    {
        name: "bulk submit on the outcome layer (BR12, FS12)",
        send: service.bulkSubmit,
        answer: { results: [], submitted_count: 0, published_count: 0, failed_count: 0, replayed: false },
        run: ({ bulkOutcome }) => bulkOutcome.submit({ body: { items: [{ slug: "po-a", expected_version: 1 }], expected_policy_revision: "persisted:1" } }),
        saved: PURCHASE_AND_FORECAST,
        refused: [],
    },
    {
        name: "draft delete",
        send: service.deleteDraft,
        answer: { deleted_slug: "po-a", matched_version: 1 },
        // The writer the dialog uses (P2-R4-F6): the outcome layer. A refused first send rejects `submit` with the same error.
        run: ({ deleteDraft }) => deleteDraft.submit({ slug: "po-a", body: { expected_version: 1 } }),
        // Same list, but the PO root keeps the cached detail of the deleted draft while its dialog holds the outcome (a predicate).
        saved: [[{ queryKey: ["purchase-po"], type: "all", predicate: expect.any(Function) }], ...PURCHASE_AND_FORECAST.slice(1)],
        refused: [],
    },
    {
        name: "submit",
        send: service.submitPurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.submit.mutateAsync({ slug: "po-a", body: { expected_version: 1, idempotency_key: KEY } }),
        saved: PURCHASE_AND_FORECAST,
        refused: [],
    },
    {
        name: "approve",
        send: service.approvePurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.approve.mutateAsync({ slug: "po-a", body: { expected_version: 2, expected_exchange_rate_history_id: "s1", idempotency_key: KEY } }),
        saved: [...PURCHASE_AND_FORECAST, PREVIEW_A],
        refused: [PREVIEW_A],
    },
    {
        name: "amend",
        send: service.amendPurchaseOrder,
        answer: { slug: "po-a" },
        run: ({ action }) => action.amend.mutateAsync({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui", idempotency_key: KEY } }),
        saved: PURCHASE_AND_FORECAST,
        refused: [],
    },
];

function mount() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    const { result } = renderHook((): Writers => ({
        form: useFormPurchaseOrder(),
        action: useActionPurchaseOrder(),
        deleteDraft: useActionPoDeleteDraft("po-a", () => null),
        bulk: useActionBulkSubmitPurchaseOrders(true),
        bulkOutcome: useActionPoBulkSubmit(),
    }), { wrapper });
    return { client, result };
}

beforeEach(() => {
    for (const mock of Object.values(service)) mock.mockReset();
});

describe("Recommendation reads after a PO lifecycle writer (T20)", () => {
    // S2-R1-F6: the full argument list per writer, compared with a spy. The refetch tests below stay as extra proof.
    test.each(writers)("$name invalidates exactly its old list with its options plus the Recommendation reads", async ({ send, answer, run, saved }) => {
        const { client, result } = mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        send.mockResolvedValueOnce(answer);

        await act(async () => { await run(result.current); });

        await vi.waitFor(() => expect(invalidate.mock.calls).toEqual(saved));
    });

    test.each(writers)("a refused $name invalidates exactly its old error list", async ({ send, run, refused }) => {
        const { client, result } = mount();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        send.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR" }));

        await act(async () => { await run(result.current).catch(() => undefined); });

        expect(invalidate.mock.calls).toEqual(refused);
    });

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
