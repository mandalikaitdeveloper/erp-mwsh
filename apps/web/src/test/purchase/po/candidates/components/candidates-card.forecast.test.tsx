/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (permission: string) => granted.has(permission) }) }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/utils/print-host")>()),
    printHtmlInHost: host.printHtmlInHost,
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

const row: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 1, year: 2027, approved_qty: 60, allocated_qty: 60, remaining_qty: 0, work_order_flow: "RECOMMENDATION",
    work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 100, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
};
const approversPayload = { approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] };
const paths = () => apiFetchMock.mock.calls.map(([path]) => String(path));
const approverCalls = () => paths().filter((path) => path.endsWith("/approvers"));

beforeEach(() => {
    apiFetchMock.mockReset();
    apiFetchMock.mockImplementation((path) => {
        if (String(path).endsWith("/approvers")) return Promise.resolve(approversPayload);
        if (String(path) === "/purchase/po/candidates/general/local") return Promise.resolve([row]);
        return Promise.reject(new Error(`unexpected ${String(path)}`));
    });
    host.printHtmlInHost.mockReset();
    host.printHtmlInHost.mockResolvedValue(undefined);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    granted = new Set();
});
afterEach(() => {
    cleanup();
    client.clear();
});

describe("PurchaseOrderCandidatesCard for a forecast key (P4-R3-F10, BR21)", () => {
    const renderCard = () => render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 1, year: 2027 }} onPeriodChange={vi.fn()} />, { wrapper });

    test("a forecast-only token (no purchase read key) sees the totals, and no approvers request leaves the page", async () => {
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        renderCard();
        expect(await screen.findByText("RM A")).toBeDefined();
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(paths()).toEqual(["/purchase/po/candidates/general/local"]);
        expect(screen.queryByLabelText("Dibuat, diketahui, dan disetujui oleh")).toBeNull();
        expect(screen.queryByLabelText("Memuat tanda tangan")).toBeNull();
    });

    test("the print control it sees works, and the print sends no approvers request either", async () => {
        granted = new Set([PERMISSIONS.forecastRm.approve]);
        renderCard();
        await screen.findByText("RM A");
        fireEvent.click(screen.getByRole("button", { name: /cetak \/ pdf/i }));
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        const html = await host.printHtmlInHost.mock.calls[0]![0]();
        expect(html).toContain("RM A");
        expect(approverCalls()).toHaveLength(0);
    });

    test("P1-R1-F9: 'Cetak terpilih' prints the selected row only, and sends no approvers request", async () => {
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        const rowB: ResponsePurchaseRmCandidateBucketDTO = { ...row, ...itemFields("rm-b", "RM B", "RM-B"), work_order_id: 2 };
        apiFetchMock.mockImplementation((path) => String(path) === "/purchase/po/candidates/general/local"
            ? Promise.resolve([row, rowB])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        renderCard();
        await screen.findByText("RM A");
        const rowA = screen.getByText("RM-A").closest("tr") as HTMLElement;
        fireEvent.click(within(rowA).getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: /cetak terpilih/i }));
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        const html = await host.printHtmlInHost.mock.calls[0]![0]();
        expect(html).toContain("RM A");
        expect(html).not.toContain("RM B");
        expect(approverCalls()).toHaveLength(0);
    });

    test("P1-R1-F10: the subtitle of a list with new-flow rows only names no old action", async () => {
        granted = new Set([PERMISSIONS.forecastRm.submit]);
        renderCard();
        await screen.findByText("RM A");
        expect(screen.queryByText(/belum seluruhnya masuk draf/)).toBeNull();
        expect(screen.queryByText(/Setujui atau koreksi WO draf/)).toBeNull();
    });

    test("P1-R1-F10: the subtitle of a list with a legacy row keeps the old action hint", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/approvers")) return Promise.resolve(approversPayload);
            return String(path) === "/purchase/po/candidates/general/local"
                ? Promise.resolve([{ ...row, work_order_flow: "LEGACY" }])
                : Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        renderCard();
        await screen.findByText("RM A");
        expect(screen.getByText(/Setujui atau koreksi WO draf sebelum menambahkannya ke draf/)).toBeDefined();
    });

    test("P1-R2-F7: a mixed list uses the summary subtitle, and the approve or correct hint sits on the legacy DRAFT row only", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        const legacyDraft: ResponsePurchaseRmCandidateBucketDTO = {
            ...row, ...itemFields("rm-l", "RM L", "RM-L"), work_order_id: 5, work_order_flow: "LEGACY", work_order_status: "DRAFT", allocated_qty: 0, remaining_qty: 100,
        };
        apiFetchMock.mockImplementation((path) => {
            if (String(path).endsWith("/approvers")) return Promise.resolve(approversPayload);
            return String(path) === "/purchase/po/candidates/general/local"
                ? Promise.resolve([row, legacyDraft])
                : Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        renderCard();
        await screen.findByText("RM A");

        expect(screen.getByText("Total kebutuhan pembelian dari WO periode terpilih.")).toBeDefined();
        expect(screen.queryByText(/belum seluruhnya masuk draf/)).toBeNull();
        const hint = "Setujui atau koreksi WO draf sebelum menambahkannya ke draf.";
        const legacyRow = screen.getByText("RM-L").closest("tr") as HTMLElement;
        const newRow = screen.getByText("RM-A").closest("tr") as HTMLElement;
        expect(within(legacyRow).getByText(hint)).toBeDefined();
        expect(within(newRow).queryByText(hint)).toBeNull();
    });

    test("a token with the purchase read key and a candidate key still loads the approvers (regression)", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        renderCard();
        await screen.findByText("RM A");
        await waitFor(() => expect(approverCalls()).toHaveLength(1));
    });

    test("a token with the read key and a forecast key loads the approvers once (the keys add up)", async () => {
        granted = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.forecastRm.submit]);
        renderCard();
        await screen.findByText("RM A");
        await waitFor(() => expect(approverCalls()).toHaveLength(1));
    });

    test("AC28d UI: a candidate-key holder whose read answers 403 sees 'Anda tidak punya akses' for the category", async () => {
        granted = new Set([PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localRead]);
        apiFetchMock.mockReset();
        apiFetchMock.mockImplementation((path) => String(path) === "/purchase/po/candidates/general/local"
            ? Promise.reject(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN" }))
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        renderCard();
        expect((await screen.findByRole("alert")).textContent).toContain("Anda tidak punya akses");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local", { searchParams: { month: 1, year: 2027 } });
        expect(approverCalls()).toHaveLength(0);
    });
});
