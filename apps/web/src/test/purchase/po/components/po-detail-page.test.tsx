/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { PurchaseOrderCommandSlot } from "@/features/purchase/po/use.po-command";
import { purchaseOrderCommandIdentity } from "@/features/purchase/po/use.po-command";
import { useTrackingAuthScope } from "@/features/purchase/tracking/tracking-scope";
import { buildPurchaseOrder } from "../fixtures";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const po = { ...buildPurchaseOrder({ status: "ORDERED" }), category: "LOCAL" as const };
let result: { data: ResponsePurchaseOrderDTO | undefined; isLoading: boolean; isError: boolean; isFetching: boolean; error: unknown; refetch: ReturnType<typeof vi.fn> };
vi.mock("@tanstack/react-router", () => ({ useParams: () => ({ slug: "po-new" }) }));
vi.mock("@/features/purchase/po/use.po", () => ({ usePurchaseOrderDetail: () => result }));
vi.mock("@/lib/query-refresh", () => ({ refetchQueryTargetsFresh: vi.fn().mockResolvedValue(true) }));
vi.mock("@/features/purchase/po/components/po-detail", () => ({
    PurchaseOrderDetail: ({ slot, editor, onRefreshResult }: { slot: PurchaseOrderCommandSlot; editor: string | null; onRefreshResult: (fresh: boolean) => void }) => {
        const identity = purchaseOrderCommandIdentity(useTrackingAuthScope(), "po-new");
        return <><button type="button" onClick={() => slot.claim({ key: "key", payload: { kind: "amend", body: { expected_version: 1, reason: "x", po_date: "2026-12-01" } }, identity, target: { slug: "po-new", kind: "amend" }, postReplayCodes: [] })}>Start attempt</button><button type="button" onClick={() => onRefreshResult(false)}>Refresh failed</button>{editor && <span>Editor {editor}</span>}</>;
    },
}));
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";
let client: QueryClient;
const page = (store: ReturnType<typeof createStore>) => <Provider store={store}><QueryClientProvider client={client}><PurchaseOrderDetailPage /></QueryClientProvider></Provider>;

describe("PO detail attempt recovery", () => {
    beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); result = { data: po, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn().mockResolvedValue({ isError: true }) }; });
    test("a 403 refetch keeps the page mounted without displaying PO data", () => {
        const store = createStore();
        store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read"], profile: { first_name: "A", last_name: null, photo: null } });
        const view = render(page(store));
        fireEvent.click(screen.getByText("Start attempt"));
        result = { ...result, isError: true, error: new Error("403") };
        view.rerender(page(store));
        expect(screen.getByText("Status penyimpanan PO belum pasti.")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
        expect(result.refetch).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Start attempt")).toBeNull();
    });
    test("client capability denial preserves the attempt and offers a reload after access is checked", async () => {
        const store = createStore();
        store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read"], profile: { first_name: "A", last_name: null, photo: null } });
        const view = render(page(store));
        fireEvent.click(screen.getByText("Start attempt"));
        const denied = { ...po, category: "FRAGRANCE" as const };
        result = { ...result, data: denied, refetch: vi.fn().mockResolvedValue({ data: denied, isError: false }) };
        view.rerender(page(store));
        expect(screen.getByText("Status penyimpanan PO belum pasti.")).toBeDefined();
        expect(screen.queryByText("Start attempt")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Akses" }));
        expect(await screen.findByText("Akses Anda berubah. Muat ulang halaman untuk melihat PO ini.")).toBeDefined();
        expect(screen.getByRole("button", { name: "Muat Ulang Halaman" })).toBeDefined();
    });
    test("the form can reopen after the detail changes to RECEIVED", () => {
        const store = createStore();
        store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read", "purchase:po:local:amend"], profile: { first_name: "A", last_name: null, photo: null } });
        const view = render(page(store));
        fireEvent.click(screen.getByText("Start attempt"));
        result = { ...result, data: { ...po, status: "RECEIVED" } };
        view.rerender(page(store));
        fireEvent.click(screen.getByRole("button", { name: "Buka Form" }));
        expect(screen.getByText("Editor amend")).toBeDefined();
    });
    test("a saved PO with a failed refresh offers a retry", async () => {
        const store = createStore();
        store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: ["purchase:po:local:read"], profile: { first_name: "A", last_name: null, photo: null } });
        result.refetch.mockResolvedValue({ data: po, isError: false });
        const view = render(page(store));
        fireEvent.click(screen.getByText("Refresh failed"));
        result = { ...result, isError: true };
        view.rerender(page(store));
        expect(screen.getByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.queryByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeNull());
    });
});
