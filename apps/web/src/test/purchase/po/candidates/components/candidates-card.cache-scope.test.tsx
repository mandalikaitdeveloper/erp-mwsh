/** @vitest-environment jsdom */
// P1-R1-F1 (high): the candidates and approvers caches belong to one account. A login, a logout, or the cross-tab signal drops
// them, and the "Status unit" region renders only for a token with the PO read key (BR21, BR27).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => granted.has(permission), hasAny: (keys: readonly string[]) => keys.some((key) => granted.has(key)) }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));

import { apiFetch } from "@/lib/api";
import { removePersonalCaches } from "@/features/auth/auth.cross-tab";
import { candidatesApproversKeys } from "@/features/purchase/po/candidates/candidates-approvers.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const PERIOD = { month: 1, year: 2027 };

const rowOf = (slug: string, name: string): ResponsePurchaseRmCandidateBucketDTO => ({
    ...itemFields(slug, name, slug.toUpperCase()),
    month: 1, year: 2027, approved_qty: 60, allocated_qty: 60, remaining_qty: 0, work_order_flow: "RECOMMENDATION",
    work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 100, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
});
const approvers = (label: string) => ({
    approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null,
    units: [{ kind: "RM_GROUP", key: "FP_LOCAL", label, stage: "DIAJUKAN", wo_count: 4, approved_count: 3, all_approved: false, can_sign: false, can_revoke: false }],
});
const renderCard = () => render(<PurchaseOrderCandidatesCard category="LOCAL" period={PERIOD} onPeriodChange={vi.fn()} />, { wrapper });
const listKey = candidatesKeys.list("LOCAL", PERIOD);

beforeEach(() => {
    apiFetchMock.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set();
});
afterEach(() => {
    cleanup();
    client.clear();
});

describe("candidates caches across accounts (P1-R1-F1)", () => {
    test("removePersonalCaches drops the list, the supplier lookup, and the approvers of every category and period", () => {
        client.setQueryData(listKey, [rowOf("rm-a", "RM A")]);
        client.setQueryData(candidatesKeys.list("IMPORT", { month: 2, year: 2027 }), [rowOf("rm-i", "RM I")]);
        client.setQueryData(candidatesKeys.suppliers("LOCAL", "item-1"), { suppliers: [] });
        client.setQueryData(candidatesApproversKeys.list("LOCAL", PERIOD), approvers("FP Local Januari 2027"));

        removePersonalCaches(client);

        expect(client.getQueryCache().findAll({ queryKey: candidatesKeys.all })).toHaveLength(0);
    });

    test("a Purchase account that logs in on the tab of a Forecast account sees no row of the earlier account", async () => {
        // Account 1 (Forecast only) opens LOCAL: the list is cached.
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        apiFetchMock.mockImplementation((path) => String(path) === "/purchase/po/candidates/general/local"
            ? Promise.resolve([rowOf("rm-a", "RM A")])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        const first = renderCard();
        expect(await screen.findByText("RM A")).toBeDefined();
        first.unmount();

        // The login of account 2 runs the same reset the login flow runs, then the other token opens the same category and period.
        removePersonalCaches(client);
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/approvers")) return Promise.resolve(approvers("FP Local Januari 2027"));
            if (String(path) === "/purchase/po/candidates/general/local") return Promise.resolve([rowOf("rm-b", "RM B")]);
            return Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        renderCard();

        expect(screen.queryByText("RM A")).toBeNull();
        expect(await screen.findByText("RM B")).toBeDefined();
        expect(screen.queryByText("RM A")).toBeNull();
    });

    test("a Forecast-only token does not render the units region from an approvers cache that an earlier token filled", async () => {
        client.setQueryData(candidatesApproversKeys.list("LOCAL", PERIOD), approvers("FP Local Januari 2027"));
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        apiFetchMock.mockImplementation((path) => String(path) === "/purchase/po/candidates/general/local"
            ? Promise.resolve([rowOf("rm-a", "RM A")])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));

        renderCard();

        expect(await screen.findByText("RM A")).toBeDefined();
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());
        expect(screen.queryByLabelText("Status unit")).toBeNull();
        expect(screen.queryByText("FP Local Januari 2027")).toBeNull();
    });

    test("the token with the PO read key still sees the units region (regression)", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/approvers")) return Promise.resolve(approvers("FP Local Januari 2027"));
            if (String(path) === "/purchase/po/candidates/general/local") return Promise.resolve([rowOf("rm-a", "RM A")]);
            return Promise.reject(new Error(`unexpected ${String(path)}`));
        });

        renderCard();

        expect(await screen.findByLabelText("Status unit")).toBeDefined();
    });
});
