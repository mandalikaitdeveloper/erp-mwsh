// T16 (ui.md U6, List loading mode): the merge preview keys on its whole input and reads again each time. The merge adds no
// list screen: the PO list keeps its infinite mode, 25 rows per page, and its `staleTime` (L396).
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestMergePreviewDTO } from "@erp/shared/purchase/po/merge/merge.schema";

const previewMock = vi.fn();
vi.mock("@/features/purchase/po/merge/merge.service", () => ({ previewMerge: (...args: unknown[]) => previewMock(...args) }));
const listMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({ list: (...args: unknown[]) => listMock(...args) }));

import { MERGE_KEY, mergeQueries } from "@/features/purchase/po/merge/merge.queries";
import { poQueries } from "@/features/purchase/po/po.queries";

const BODY: RequestMergePreviewDTO = { drafts: [{ slug: "po-a", expected_version: 3 }, { slug: "po-b", expected_version: 2 }], main_slug: "po-a" };

beforeEach(() => {
    previewMock.mockReset();
    listMock.mockReset();
});

describe("merge query factory", () => {
    it("nests the key under the feature root", () => {
        expect(mergeQueries.preview(BODY).queryKey[0]).toBe(MERGE_KEY);
    });

    it("keys the preview on the whole input: the drafts, their versions, and the main draft", () => {
        const key = mergeQueries.preview(BODY).queryKey;
        expect(mergeQueries.preview({ ...BODY }).queryKey).toEqual(key);
        expect(mergeQueries.preview({ ...BODY, main_slug: "po-b" }).queryKey).not.toEqual(key);
        expect(mergeQueries.preview({ ...BODY, drafts: [{ slug: "po-a", expected_version: 4 }, { slug: "po-b", expected_version: 2 }] }).queryKey).not.toEqual(key);
        expect(mergeQueries.preview({ ...BODY, drafts: [...BODY.drafts, { slug: "po-c", expected_version: 1 }] }).queryKey).not.toEqual(key);
    });

    it("U6: the preview reads again each time (staleTime 0) and sends the input once per read", async () => {
        previewMock.mockResolvedValue({ drafts: [], differences: [], result: null, blockers: [] });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const options = mergeQueries.preview(BODY);

        expect(options.staleTime).toBe(0);
        await client.fetchQuery(options);
        await client.fetchQuery(options);

        expect(previewMock.mock.calls).toEqual([[BODY], [BODY]]);
    });

    it("List loading mode: the PO list keeps the infinite feed, 25 rows per page, and its staleTime", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const feed = poQueries.feed({ search: "dpo" });

        expect(feed.staleTime).toBe(30_000);
        await client.fetchInfiniteQuery(feed);

        expect(listMock.mock.calls).toEqual([[{ search: "dpo", page: 1, take: 25 }]]);
    });
});
