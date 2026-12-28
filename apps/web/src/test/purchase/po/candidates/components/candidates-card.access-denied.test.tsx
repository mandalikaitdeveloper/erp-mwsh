/** @vitest-environment jsdom */
// P1-R1-F3: after a closed legacy unit (409 on the mutation), the reread of the category answers 403. The open detail sheet
// closes and its old actions disappear, though the cache still holds the old row (BR27, AC28d).
// P1-R1-F5: a legacy row of a token without the PO read key shows the read reason where the Detail button would be (R37).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => granted.has(permission), hasAny: (keys: readonly string[]) => keys.some((key) => granted.has(key)) }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));

import { ApiClientError, apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
const LIST_PATH = "/purchase/po/candidates/general/local";
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

const legacyRow: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 1, year: 2027, approved_qty: 30, allocated_qty: 0, remaining_qty: 30, work_order_flow: "LEGACY",
    work_order_id: 7, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 30, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
};
const recommendationRow: ResponsePurchaseRmCandidateBucketDTO = { ...legacyRow, ...itemFields("rm-n", "RM Baru", "RM-N"), work_order_id: 8, work_order_flow: "RECOMMENDATION" };
const approversPayload = { approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] };
const suppliersPayload = { ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: 3, is_preferred: true, merge_draft: null }] };
const renderCard = () => render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 1, year: 2027 }} onPeriodChange={vi.fn()} />, { wrapper });

beforeEach(() => {
    apiFetchMock.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set();
});
afterEach(() => {
    cleanup();
    client.clear();
});

describe("a 403 reread closes the open detail sheet (P1-R1-F3)", () => {
    test("409 RECOMMENDATION_LEGACY_CLOSED on Tambah ke PO, then 403 on the list: no sheet, no old action, the Alert shows", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localCandidateApprove]);
        let listReads = 0;
        apiFetchMock.mockImplementation((path) => {
            const url = String(path);
            if (url === LIST_PATH) {
                listReads += 1;
                return listReads === 1 ? Promise.resolve([legacyRow]) : Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }));
            }
            if (url.endsWith("/approvers")) return Promise.resolve(approversPayload);
            if (url === `/purchase/po/candidates/general/local/${itemIdOf("rm-a")}/suppliers`) return Promise.resolve(suppliersPayload);
            if (url.endsWith("/add-to-draft")) return Promise.reject(new ApiClientError(409, "Unit lama sudah selesai", { code: "RECOMMENDATION_LEGACY_CLOSED" }));
            return Promise.reject(new Error(`unexpected ${url}`));
        });
        renderCard();

        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        fireEvent.click(await screen.findByRole("button", { name: "Tambah ke PO Supplier A" }));

        await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Anda tidak punya akses"));
        expect(listReads).toBeGreaterThanOrEqual(2);
        await waitFor(() => expect(screen.queryByRole("button", { name: "Tambah ke PO Supplier A" })).toBeNull());
        expect(screen.queryByLabelText("Work Order kandidat")).toBeNull();
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});

describe("the read reason of a legacy row without the PO read key (P1-R1-F5)", () => {
    test("a Forecast-only token sees the reason on a legacy row, none on a new-flow row, and no Detail button", async () => {
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        apiFetchMock.mockImplementation((path) => String(path) === LIST_PATH
            ? Promise.resolve([legacyRow, recommendationRow])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        renderCard();

        const legacyTr = (await screen.findByText("RM-A")).closest("tr") as HTMLElement;
        const newTr = screen.getByText("RM-N").closest("tr") as HTMLElement;
        expect(within(legacyTr).getByText("Perlu akses baca PO Lokal")).toBeDefined();
        expect(within(newTr).queryByText(/^Perlu akses/)).toBeNull();
        expect(screen.queryByRole("button", { name: /^Detail/ })).toBeNull();
    });

    test("a list of new-flow rows only has no read reason column", async () => {
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        apiFetchMock.mockImplementation((path) => String(path) === LIST_PATH
            ? Promise.resolve([recommendationRow])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        renderCard();

        await screen.findByText("RM-N");
        expect(screen.queryByText(/^Perlu akses/)).toBeNull();
    });

    test("a token with the read key keeps the Detail button on the legacy row (regression)", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/approvers")) return Promise.resolve(approversPayload);
            return String(path) === LIST_PATH ? Promise.resolve([legacyRow]) : Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        renderCard();

        expect(await screen.findByRole("button", { name: "Detail RM A" })).toBeDefined();
        expect(screen.queryByText(/^Perlu akses/)).toBeNull();
    });
});
