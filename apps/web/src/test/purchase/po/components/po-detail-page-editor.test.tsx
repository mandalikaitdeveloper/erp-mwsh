/** @vitest-environment jsdom */
import { expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { buildPurchaseOrder } from "../fixtures";

const renders = vi.hoisted(() => [] as string[]);
vi.mock("@/features/purchase/po/components/actions/amend-drawer", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/components/actions/amend-drawer")>();
    return { ...actual, AmendDrawer: (props: Parameters<typeof actual.AmendDrawer>[0]) => {
        renders.push(props.po.slug);
        return <actual.AmendDrawer {...props} />;
    } };
});
vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: async (slug: string) => ({ ...buildPurchaseOrder({ status: "ORDERED" }), slug }),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(async () => ({ id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: "2026-11-25T00:00:00Z", stale: false })),
}));
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

test("navigation to cached PO never renders the old editor for its data", async () => {
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const purchase = createRoute({ getParentRoute: () => application, path: "/purchase/po/$slug/", component: PurchaseOrderDetailPage });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([purchase])]), history: createMemoryHistory({ initialEntries: ["/purchase/po/po-a/"] }) });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
    client.setQueryData(purchasePoKeys.detail("po-b"), { ...buildPurchaseOrder({ status: "ORDERED" }), slug: "po-b" });
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read", "purchase:po:local:amend"], profile: { first_name: "A", last_name: null, photo: null } });
    render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Ubah PO" }));
    expect(await screen.findByLabelText("Catatan perubahan")).toBeDefined();
    renders.length = 0;
    act(() => { router.history.push("/purchase/po/po-b/"); });
    await waitFor(() => expect(screen.queryByLabelText("Catatan perubahan")).toBeNull());
    expect(renders).not.toContain("po-b");
});
