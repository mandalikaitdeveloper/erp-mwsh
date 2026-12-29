import { beforeEach, describe, expect, test, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));

import * as revisionService from "@/features/purchase/po/revision/revision.service";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { revisionQueries, revisionKeys } from "@/features/purchase/po/revision/revision.queries";

const listMock = vi.mocked(revisionService.listRevisions);
const readMock = vi.mocked(revisionService.getRevision);

beforeEach(() => {
    listMock.mockReset();
    readMock.mockReset();
});

describe("revisionKeys (PU3 T54)", () => {
    test("sit under the PO root, so a PO write marks them stale", () => {
        expect(revisionKeys.list("po-a")).toEqual(["purchase-po", "revisions", "po-a"]);
        expect(revisionKeys.list("po-a").slice(0, purchasePoKeys.all.length)).toEqual([...purchasePoKeys.all]);
        expect(revisionKeys.read("po-a", "rev-1")).toEqual(["purchase-po", "revisions", "po-a", "rev-1"]);
    });

    test("the list key is a prefix of the read key (one invalidation covers both)", () => {
        expect(revisionKeys.read("po-a", "rev-1").slice(0, 3)).toEqual([...revisionKeys.list("po-a")]);
    });

    test("the keys of two POs do not mix", () => {
        expect(revisionKeys.list("po-a")).not.toEqual(revisionKeys.list("po-b"));
    });
});

describe("revisionQueries (PU3 T54)", () => {
    test("list uses the list key and a staleTime of 30 s for the Revisi PO section (ui.md List loading mode)", async () => {
        listMock.mockResolvedValueOnce({ items: [] });
        const options = revisionQueries.list("po-a");
        expect(options.queryKey).toEqual(revisionKeys.list("po-a"));
        expect(options.staleTime).toBe(30_000);
        await new QueryClient().fetchQuery(options);
        expect(listMock.mock.calls).toEqual([["po-a"]]);
    });

    test("read uses the read key and always reads again, because a pending compare is computed on the current PO", async () => {
        readMock.mockResolvedValueOnce({} as never);
        const options = revisionQueries.read("po-a", "rev-1");
        expect(options.queryKey).toEqual(revisionKeys.read("po-a", "rev-1"));
        expect(options.staleTime).toBe(0);
        await new QueryClient().fetchQuery(options);
        expect(readMock.mock.calls).toEqual([["po-a", "rev-1"]]);
    });
});
