// T16 (ui.md U6): the split preview keys on its whole input and reads again each time (staleTime 0).
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestSplitPreviewDTO } from "@erp/shared/purchase/po/split/split.schema";

const previewMock = vi.fn();
vi.mock("@/features/purchase/po/split/split.service", () => ({ previewSplit: (...args: unknown[]) => previewMock(...args) }));

import { SPLIT_KEY, splitQueries } from "@/features/purchase/po/split/split.queries";

const BODY: RequestSplitPreviewDTO = {
    expected_version: 3,
    kind: "LINES",
    parts: [{ lines: [{ line_slug: "line-a", quantity: 4000 }] }],
    keep: [{ line_slug: "line-a", quantity: 6000 }],
};

beforeEach(() => previewMock.mockReset());

describe("split query factory", () => {
    it("nests the key under the feature root", () => {
        expect(splitQueries.preview("po-a", BODY).queryKey[0]).toBe(SPLIT_KEY);
    });

    it("keys the preview on the whole input: the PO, the version, the kind, the parts, and the rest", () => {
        const key = splitQueries.preview("po-a", BODY).queryKey;
        expect(splitQueries.preview("po-a", { ...BODY }).queryKey).toEqual(key);
        expect(splitQueries.preview("po-b", BODY).queryKey).not.toEqual(key);
        expect(splitQueries.preview("po-a", { ...BODY, expected_version: 4 }).queryKey).not.toEqual(key);
        expect(splitQueries.preview("po-a", { ...BODY, kind: "PRIORITY", parts: undefined, keep: undefined }).queryKey).not.toEqual(key);
        expect(splitQueries.preview("po-a", { ...BODY, parts: [{ lines: [{ line_slug: "line-a", quantity: 3000 }] }] }).queryKey).not.toEqual(key);
        expect(splitQueries.preview("po-a", { ...BODY, keep: [{ line_slug: "line-a", quantity: 5000 }] }).queryKey).not.toEqual(key);
    });

    it("U6: the preview reads again each time (staleTime 0) and sends the input once per read", async () => {
        previewMock.mockResolvedValue({ drafts: [], blockers: [] });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const options = splitQueries.preview("po-a", BODY);

        expect(options.staleTime).toBe(0);
        await client.fetchQuery(options);
        await client.fetchQuery(options);

        expect(previewMock.mock.calls).toEqual([["po-a", BODY], ["po-a", BODY]]);
    });
});
