/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getDefaultStore } from "jotai";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (permission: string) => granted.has(permission) }) }));

import { ApiClientError, apiFetch } from "@/lib/api";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { RmSupplierCompareDialog } from "@/features/purchase/po/candidates/components/rm-supplier-compare-dialog";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = itemIdOf("rm-a");
const TEXT = "Unit lama sudah selesai. Tidak ada aksi lagi.";
const closed = () => new ApiClientError(409, "Unit lama sudah selesai", { code: "RECOMMENDATION_LEGACY_CLOSED" });
const LIST_KEY = candidatesKeys.list("LOCAL", { month: 1, year: 2027 });
const PO_KEY = purchasePoKeys.list({});
let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
    granted = new Set();
    getDefaultStore().set(errorAtom, { message: "" });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(LIST_KEY, []);
    client.setQueryData(PO_KEY, { items: [] });
});
afterEach(cleanup);

const writes = () => apiFetchMock.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method !== undefined);

describe("the closed legacy unit on the four old actions (PJ2, AC56, P4-R8-F5)", () => {
    const draft = { id: 7, version: 1, status: "DRAFT" as const, quantity: 120 };
    const renderPanel = (props: Partial<Parameters<typeof CandidateWorkOrderPanel>[0]> = {}) => render(
        <CandidateWorkOrderPanel scope="LOCAL" itemId={ITEM_ID} month={1} year={2027} workOrder={draft} correction={null} uom="KG" {...props} />,
        { wrapper },
    );
    const expectClosed = async (method: string) => {
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe(TEXT));
        expect(writes()).toHaveLength(1);
        expect(writes()[0]?.[1]).toMatchObject({ method });
        await waitFor(() => expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true));
        expect(client.getQueryState(PO_KEY)?.isInvalidated).toBe(true);
    };

    test("WO approve shows the closed text, refreshes the candidates and PO queries, and sends one request", async () => {
        granted = new Set([PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockRejectedValue(closed());
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /Setujui WO/ }));
        await expectClosed("POST");
    });

    test("correction save shows the closed text, refreshes the queries, and sends one request", async () => {
        granted = new Set([PERMISSIONS.purchase.localCandidateCorrection]);
        apiFetchMock.mockRejectedValue(closed());
        renderPanel({ correction: { quantity: 100, reason: null, version: 1, updated_by: null, updated_at: null } });
        fireEvent.change(screen.getByLabelText(/Kuantitas koreksi/), { target: { value: "140" } });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await expectClosed("PUT");
    });

    test("correction delete shows the closed text, refreshes the queries, and sends one request", async () => {
        granted = new Set([PERMISSIONS.purchase.localCandidateCorrection]);
        apiFetchMock.mockRejectedValue(closed());
        renderPanel({ correction: { quantity: 100, reason: "Buffer", version: 1, updated_by: null, updated_at: null } });
        fireEvent.click(screen.getByRole("button", { name: /^Hapus koreksi$/ }));
        await screen.findByRole("dialog");
        fireEvent.click(screen.getByRole("button", { name: /^Hapus$/ }));
        await expectClosed("DELETE");
    });

    test("Tambah ke PO shows the closed text, not the 'draft changed' text or the review hint, and sends one request", async () => {
        // "Tambah ke PO" needs the read key and the write key of the category (R37).
        granted = new Set([PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localRead]);
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/suppliers")) {
                return Promise.resolve({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] });
            }
            if (String(path).endsWith("/add-to-draft")) return Promise.reject(closed());
            return Promise.reject(new Error(`Unexpected request: ${String(path)}`));
        });
        render(<RmSupplierCompareDialog scope="LOCAL" itemId={ITEM_ID} defaultQty={30} open onOpenChange={() => {}} createPerm={PERMISSIONS.purchase.localWrite} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /tambah ke po/i }));
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe(TEXT));
        expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/add-to-draft"))).toHaveLength(1);
        await waitFor(() => expect(client.getQueryState(PO_KEY)?.isInvalidated).toBe(true));
        expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
        expect(screen.queryByText(/Data WO atau harga supplier berubah/)).toBeNull();
    });
});
