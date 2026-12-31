// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as ApprovalsRoute } from "@/app/(application)/purchase/po/approvals/index";
import { Route as DeletedDraftsRoute } from "@/app/(application)/purchase/po/deleted-drafts/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";
import { purchaseOrderFeedQuery } from "@/features/purchase/po/po-list-tabs";
import { writePurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

type LoaderInput = { context: { store: ReturnType<typeof createStore>; queryClient: ReturnType<typeof recordingQueryClient> }; deps: { search: unknown } };
type LoaderRoute = { options: { loader?: unknown; pendingComponent?: unknown; errorComponent?: unknown } };

function loaderOf(route: LoaderRoute): (input: LoaderInput) => unknown {
    const loader = route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected a loader function");
    return loader as (input: LoaderInput) => unknown;
}

function makeUser(): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions: [],
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

function setup(search: unknown, withUser = true) {
    const store = createStore();
    if (withUser) store.set(currentUserAtom, makeUser());
    const queryClient = recordingQueryClient();
    return { queryClient, input: { context: { store, queryClient }, deps: { search } } as LoaderInput };
}

describe("PO list route loaders do not wait for their list (BR1, BR4)", () => {
    it("approvals starts the approvals query and returns at once", async () => {
        const search = { page: 2, take: 25 };
        const { queryClient, input } = setup(search);
        expect(await loaderOutcome(() => loaderOf(ApprovalsRoute as LoaderRoute)(input))).toBe("resolved");
        expect(queryClient.queries.map((entry) => entry.queryKey)).toEqual([poQueries.approvals(search as never).queryKey]);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("deleted drafts starts the audit list query and returns at once", async () => {
        const search = { page: 1, take: 25, search: "abc" };
        const { queryClient, input } = setup(search);
        expect(await loaderOutcome(() => loaderOf(DeletedDraftsRoute as LoaderRoute)(input))).toBe("resolved");
        expect(queryClient.queries.map((entry) => entry.queryKey)).toEqual([deletionAuditQueries.list(search as never).queryKey]);
        expect(queryClient.queries[0]?.staleTime).toBe("static");
    });

    it("PO list starts the document feed and returns at once", async () => {
        const search = { category: "LOCAL", status: "DRAFT" };
        const { queryClient, input } = setup(search);
        expect(await loaderOutcome(() => loaderOf(PurchaseOrderListRoute as LoaderRoute)(input))).toBe("resolved");
        expect(queryClient.infiniteQueries.map((entry) => entry.queryKey)).toEqual([poQueries.feed(purchaseOrderFeedQuery(search as never)).queryKey]);
        expect(queryClient.infiniteQueries[0]?.staleTime).toBe("static");
    });

    it("PO list keeps its early return: no user starts no feed", async () => {
        const noUser = setup({ category: "LOCAL", status: "DRAFT" }, false);
        expect(loaderOf(PurchaseOrderListRoute as LoaderRoute)(noUser.input)).toBeUndefined();
        expect(noUser.queryClient.infiniteQueries).toEqual([]);
    });

    it("PO list starts the Draft feed for a URL without a tab (BR2, AC21)", async () => {
        const noTab = setup({ category: "LOCAL" });
        loaderOf(PurchaseOrderListRoute as LoaderRoute)(noTab.input);
        expect(noTab.queryClient.infiniteQueries.map((entry) => entry.queryKey)).toEqual([poQueries.feed(purchaseOrderFeedQuery({ category: "LOCAL", tab: "draft" })).queryKey]);
    });

    it("Ordered starts no document feed, also with a stored Per PO, because it lists items only", () => {
        writePurchaseOrderViewMode("u1", "po");
        for (const search of [{ category: "LOCAL", tab: "ordered" }, { category: "LOCAL", scope: "open" }, { category: "LOCAL", scope: "all" }, { category: "LOCAL", status: "RECEIVED" }]) {
            const { queryClient, input } = setup(search);
            expect(loaderOf(PurchaseOrderListRoute as LoaderRoute)(input)).toBeUndefined();
            expect(queryClient.infiniteQueries).toEqual([]);
        }
        window.localStorage.clear();
    });

    it("Cancelled follows the stored choice: Per PO starts the document feed, Per Item does not", () => {
        const search = { category: "LOCAL", tab: "cancelled" };
        writePurchaseOrderViewMode("u1", "po");
        const perPo = setup(search);
        loaderOf(PurchaseOrderListRoute as LoaderRoute)(perPo.input);
        expect(perPo.queryClient.infiniteQueries.map((entry) => entry.queryKey)).toEqual([poQueries.feed(purchaseOrderFeedQuery(search as never)).queryKey]);

        writePurchaseOrderViewMode("u1", "item");
        const perItem = setup(search);
        loaderOf(PurchaseOrderListRoute as LoaderRoute)(perItem.input);
        expect(perItem.queryClient.infiniteQueries).toEqual([]);
        window.localStorage.clear();
    });

    it("no PO list route keeps a dead pendingComponent, and each keeps its errorComponent (D4)", () => {
        for (const route of [PurchaseOrderListRoute, ApprovalsRoute, DeletedDraftsRoute] as LoaderRoute[]) {
            expect(route.options.pendingComponent).toBeUndefined();
            expect(route.options.errorComponent).toBeTypeOf("function");
        }
    });
});
