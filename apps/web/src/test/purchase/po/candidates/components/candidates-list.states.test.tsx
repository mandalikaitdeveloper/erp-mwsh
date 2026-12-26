/** @vitest-environment jsdom */
// T65 sweep (L230): the row "Kandidat WO tab" of the States table of ui.md: the existing skeleton, the existing empty
// text, and the existing error with its retry. Each state is rendered for a forecast-only token (the new-flow reader).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const held = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (perm: string) => held.keys.has(perm) }) }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

const row: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-n", "RM Baru", "RM-N"),
    month: 1, year: 2027, approved_qty: 60,
    work_order_id: 2, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 60, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
    allocated_qty: 0, remaining_qty: 60, work_order_flow: "RECOMMENDATION",
};

type PanelState = { rows?: ResponsePurchaseRmCandidateBucketDTO[]; loading?: boolean; error?: unknown; refetch?: () => void };
function Panel({ rows, loading = false, error, refetch = () => undefined }: PanelState) {
    return (
        <RmCandidatesList
            scope="LOCAL" viewKey="LOCAL:2027-1" title="Kebutuhan dari WO" subtitle="Daftar" data={rows} isLoading={loading} isError={error !== undefined}
            error={error} refetch={refetch}
            readPerm={[PERMISSIONS.purchase.localRead, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve]}
            createPerm={PERMISSIONS.purchase.localWrite} detailPerm={PERMISSIONS.purchase.localRead}
        />
    );
}

beforeEach(() => { held.keys = new Set([PERMISSIONS.forecastRm.submit]); });
afterEach(cleanup);

describe("Kandidat WO tab: States (ui.md → States)", () => {
    test("Loading: Given the read is pending, then skeleton rows show, and no table, empty text, or error shows", () => {
        const { container } = render(<Panel loading />, { wrapper });
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.queryByText(/Tidak ada bahan baku/)).toBeNull();
        expect(screen.queryByText("Gagal memuat Kebutuhan dari WO")).toBeNull();
    });

    test("Empty: Given the read answers no row, then the existing empty text shows and no skeleton or info strip shows", () => {
        const { container } = render(<Panel rows={[]} />, { wrapper });
        expect(screen.getByText("Tidak ada bahan baku yang perlu dipesan pada periode ini.")).toBeDefined();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
        expect(screen.queryByText(/Halaman ini hanya menampilkan total pembelian/)).toBeNull();
    });

    test("Error: Given a 500 on the read, then the existing error shows and 'Coba lagi' reads the list again once", () => {
        const refetch = vi.fn();
        render(<Panel error={new ApiClientError(500, "boom")} refetch={refetch} />, { wrapper });
        expect(screen.getByText("Gagal memuat Kebutuhan dari WO")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /coba lagi/i }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("Rows: Given a new-flow row, then the table shows and no empty text, skeleton, or error shows", () => {
        const { container } = render(<Panel rows={[row]} />, { wrapper });
        expect(screen.getByText("RM-N")).toBeDefined();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
        expect(screen.queryByText(/Tidak ada bahan baku/)).toBeNull();
        expect(screen.queryByText("Gagal memuat Kebutuhan dari WO")).toBeNull();
    });
});
