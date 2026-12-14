/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAny: () => true }) }));
const apiFetchMock = vi.mocked(apiFetch);
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

const HINT = "Menunggu rilis (TTD approver)";
const row = (slug: string, name: string, id: number, released: boolean): ResponsePurchaseRmCandidateBucketDTO => ({
    ...itemFields(slug, name, slug.toUpperCase()), month: 8, year: 2026, approved_qty: 120,
    work_order_id: id, work_order_version: 1, work_order_released: released, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL", unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
});
const compare = (slug: string) => ({ ...itemFields(slug, slug, slug.toUpperCase()), suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true, merge_draft: null }] });

function renderRows(rows: ResponsePurchaseRmCandidateBucketDTO[]) {
    apiFetchMock.mockImplementation((path) => {
        const match = /\/fragrance\/([^/]+)\/suppliers$/.exec(String(path));
        if (match) return Promise.resolve(compare(match[1] as string));
        if (path === "/master/exchange-rates") return Promise.resolve({ id: "rate", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date().toISOString(), stale: false });
        return Promise.reject(new Error(`Unexpected request: ${String(path)}`));
    });
    return render(<RmCandidatesList scope="FRAGRANCE" viewKey="release" title="RM Perlu Diorder" subtitle="Daftar kandidat" data={rows} isLoading={false} isError={false} refetch={() => undefined} readPerm={PERMISSIONS.purchase.fragranceRead} createPerm={PERMISSIONS.purchase.fragranceWrite} />, { wrapper });
}
const addButton = () => screen.findByRole("button", { name: "Tambah ke PO Supplier A" }) as Promise<HTMLButtonElement>;

beforeEach(() => { apiFetchMock.mockReset(); });

describe("Tambah ke PO gate per Work Order (BR28, BR30, AC46, AC48)", () => {
    test("a released Work Order (DIRILIS or legacy) keeps Tambah ke PO enabled", async () => {
        renderRows([row("rm-a", "RM A", 1, true)]);
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));

        expect((await addButton()).disabled).toBe(false);
        expect(screen.queryByText(HINT)).toBeNull();
    });

    test("a Work Order that is not released has Tambah ke PO disabled with the release hint", async () => {
        renderRows([row("rm-a", "RM A", 1, false)]);
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));

        expect((await addButton()).disabled).toBe(true);
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test("a mixed list gates each row on its own Work Order", async () => {
        renderRows([row("rm-a", "RM A", 1, true), row("rm-b", "RM B", 2, false)]);

        fireEvent.click(screen.getByRole("button", { name: "Detail RM B" }));
        expect((await addButton()).disabled).toBe(true);
        expect(screen.getByText(HINT)).toBeTruthy();

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));
        expect((await addButton()).disabled).toBe(false);
        expect(screen.queryByText(HINT)).toBeNull();
    });
});
