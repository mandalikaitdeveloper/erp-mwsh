/** @vitest-environment jsdom */
// P1-R1-F6: the single and the bulk WO approve are `forbidActAs` (api.md:252). An act-as session neither sees an enabled
// action nor sends the request (BR19).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { useDraftBulkApprove } from "@/features/purchase/po/candidates/use.candidates";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "./item-fixtures";

vi.mock("@/features/purchase/po/candidates/candidates.service");
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: ReactNode }) => <>{children}</> }));
const approveMock = vi.mocked(candidatesService.approveCandidateWorkOrder);
const bulkMock = vi.mocked(candidatesService.approveCandidateWorkOrderBulk);

const ITEM_ID = itemIdOf("rm-a");
const draft = { id: 7, version: 1, status: "DRAFT" as const, quantity: 120 };
const row: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"), month: 8, year: 2026, approved_qty: 0,
    work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 10, correction: null,
    supplier_slug: "sup", supplier_name: "Sup", source: "LOCAL", unit_price: 1, currency: "IDR", min_buy: null, locked_rate: null,
};

let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}

beforeEach(() => {
    approveMock.mockReset();
    bulkMock.mockReset();
    store = createStore();
});
afterEach(cleanup);

describe("the single WO approve under act-as (P1-R1-F6)", () => {
    const renderPanel = () => render(<CandidateWorkOrderPanel scope="LOCAL" itemId={ITEM_ID} month={8} year={2026} workOrder={draft} correction={null} uom="KG" />, { wrapper });

    test("an act-as session has the button disabled with the reason, and a click sends nothing", () => {
        store.set(actAsTokenAtom, "act-as-token");
        renderPanel();
        const button = screen.getByRole("button", { name: /Setujui WO/ });
        expect((button as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Persetujuan WO tidak bisa dilakukan saat act-as")).toBeDefined();
        fireEvent.click(button);
        expect(approveMock).not.toHaveBeenCalled();
    });

    test("the own session approves as before (regression)", async () => {
        approveMock.mockResolvedValue({} as never);
        renderPanel();
        const button = screen.getByRole("button", { name: /Setujui WO/ });
        expect((button as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByText(/saat act-as/)).toBeNull();
        fireEvent.click(button);
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
    });
});

describe("the bulk WO approve under act-as (P1-R1-F6)", () => {
    const setup = () => renderHook(() => useDraftBulkApprove({ rows: [row], category: "LOCAL", viewKey: "v1", onApproved: vi.fn() }), { wrapper });

    test("an act-as session has no eligible row, the reason is on the skipped row, and nothing is sent", async () => {
        store.set(actAsTokenAtom, "act-as-token");
        const { result } = setup();
        expect(result.current.eligible).toEqual([]);
        expect(result.current.skipped.map((item) => item.reason)).toEqual(["Persetujuan WO tidak bisa dilakukan saat act-as"]);
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", [{ key: "1", workOrderId: 1, version: 1, category: "LOCAL", name: "RM A", code: "RM-A", quantity: 10 }]); });
        expect(closed).toBe(false);
        expect(bulkMock).not.toHaveBeenCalled();
    });

    test("an act-as session that starts after the review opened still sends nothing", async () => {
        const { result } = setup();
        const confirmed = result.current.eligible;
        expect(confirmed).toHaveLength(1);
        store.set(actAsTokenAtom, "act-as-token");
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", confirmed); });
        expect(closed).toBe(false);
        expect(bulkMock).not.toHaveBeenCalled();
    });

    test("the own session still approves (regression)", async () => {
        bulkMock.mockResolvedValue({ approved_count: 1, failed_count: 0, results: [{ work_order_id: 1, status: "APPROVED", code: null, message: null, work_order: null }] } as never);
        const { result } = setup();
        await act(async () => { await result.current.approve("LOCAL", result.current.eligible); });
        expect(bulkMock).toHaveBeenCalledTimes(1);
    });
});
