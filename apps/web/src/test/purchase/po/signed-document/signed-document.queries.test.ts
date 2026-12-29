// PU3 T49: the query factory of the signed documents. The history panel reads with staleTime 30 s (ui.md → List loading mode, L396).
import { describe, expect, test, vi } from "vitest";

const listMock = vi.fn();
vi.mock("@/features/purchase/po/signed-document/signed-document.service", () => ({ list: (...args: unknown[]) => listMock(...args) }));

import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { signedDocumentKeys, signedDocumentQueries, SIGNED_DOCUMENT_STALE_MS } from "@/features/purchase/po/signed-document/signed-document.queries";

describe("signedDocumentQueries", () => {
    test("the key sits under the PO root and names the PO, so a PO write refreshes it", () => {
        expect(signedDocumentKeys.list("po-a")).toEqual([...purchasePoKeys.all, "signed-documents", "po-a"]);
        expect(signedDocumentKeys.list("po-a")).not.toEqual(signedDocumentKeys.list("po-b"));
    });

    test("list() keeps the data fresh for 30 s", () => {
        expect(SIGNED_DOCUMENT_STALE_MS).toBe(30_000);
        expect(signedDocumentQueries.list("po-a").staleTime).toBe(30_000);
    });

    test("list() queryFn calls the service with the slug", async () => {
        listMock.mockResolvedValue({ items: [] });
        const options = signedDocumentQueries.list("po-a");
        await (options.queryFn as () => Promise<unknown>)();
        expect(listMock.mock.calls).toEqual([["po-a"]]);
    });
});
