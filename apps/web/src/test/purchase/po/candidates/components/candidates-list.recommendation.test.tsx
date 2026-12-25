/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const held = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (perm: string) => held.keys.has(perm) }) }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

const base: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 1, year: 2027, approved_qty: 120,
    work_order_id: 1, work_order_version: 1,
    work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
};
// AC49: a unit in REVISION_REQUIRED. Its WO is DRAFT again with the revised quantity 100, and 60 kg stay allocated.
const revision: ResponsePurchaseRmCandidateBucketDTO = {
    ...base, ...itemFields("rm-n", "RM Baru", "RM-N"),
    work_order_id: 2, work_order_status: "DRAFT", work_order_quantity: 100, approved_qty: 60, allocated_qty: 60, remaining_qty: 0,
    work_order_flow: "RECOMMENDATION",
};
const legacy: ResponsePurchaseRmCandidateBucketDTO = { ...base, work_order_flow: "LEGACY", allocated_qty: 20, remaining_qty: 100 };

const readKeys: PermissionKey[] = [PERMISSIONS.purchase.localRead, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve];
function Panel({ rows, error = false, errorValue }: { rows?: ResponsePurchaseRmCandidateBucketDTO[]; error?: boolean; errorValue?: unknown }) {
    return (
        <RmCandidatesList
            scope="LOCAL" viewKey="LOCAL:2027-1" title="Kebutuhan dari WO" subtitle="Daftar" data={rows} isLoading={false} isError={error}
            error={errorValue} refetch={() => undefined}
            readPerm={readKeys} createPerm={PERMISSIONS.purchase.localWrite} detailPerm={PERMISSIONS.purchase.localRead}
        />
    );
}

const cellOf = (rowText: string, header: string): string => {
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    const index = headers.indexOf(header);
    expect(index, `column ${header}`).toBeGreaterThanOrEqual(0);
    const tr = screen.getByText(rowText).closest("tr") as HTMLElement;
    return within(tr).getAllByRole("cell")[index]?.textContent ?? "";
};

beforeEach(() => { held.keys = new Set(); });
afterEach(cleanup);

describe("Kandidat WO as a read-only totals page (BR21, A19, AC49, AC28)", () => {
    test("AC49: a DRAFT WO of a revision still shows 60 KG as approved and allocated, and the remaining quantity 0", () => {
        held.keys = new Set([PERMISSIONS.forecastRm.submit]);
        render(<Panel rows={[revision]} />, { wrapper });
        expect(cellOf("RM-N", "Disetujui")).toBe("60 KG");
        expect(cellOf("RM-N", "Teralokasi")).toBe("60 KG");
        expect(cellOf("RM-N", "Sisa")).toBe("0 KG");
        expect(cellOf("RM-N", "Kuantitas WO")).toContain("100 KG");
    });

    test("P1-R1-F8: Disetujui, Teralokasi, and Sisa each read their own field when the three values differ", () => {
        held.keys = new Set([PERMISSIONS.forecastRm.submit]);
        render(<Panel rows={[{ ...revision, approved_qty: 80, allocated_qty: 30, remaining_qty: 50 }]} />, { wrapper });
        expect(cellOf("RM-N", "Disetujui")).toBe("80 KG");
        expect(cellOf("RM-N", "Teralokasi")).toBe("30 KG");
        expect(cellOf("RM-N", "Sisa")).toBe("50 KG");
    });

    test("a forecast-only token (no purchase key) reads the rows, and a new-flow row has no Detail button and no action", () => {
        held.keys = new Set([PERMISSIONS.forecastRm.approve]);
        render(<Panel rows={[revision]} />, { wrapper });
        expect(screen.getByText("RM-N")).toBeDefined();
        expect(screen.queryByRole("button", { name: /^Detail/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /setujui wo|tambah ke po|simpan koreksi/i })).toBeNull();
    });

    test("a holder of the purchase read key still gets no old action on a new-flow row, and keeps Detail on a legacy row", () => {
        held.keys = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localCandidateApprove]);
        render(<Panel rows={[revision, legacy]} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Detail RM Baru" })).toBeNull();
        expect(screen.getByRole("button", { name: "Detail RM A" })).toBeDefined();
        // The legacy row beside a new-flow row shows its totals too.
        expect(cellOf("RM-A", "Teralokasi")).toBe("20 KG");
        expect(cellOf("RM-A", "Sisa")).toBe("100 KG");
    });

    test("the info strip names where the approval lives, only when a new-flow row is listed (AC28)", () => {
        held.keys = new Set([PERMISSIONS.forecastRm.submit]);
        const view = render(<Panel rows={[revision]} />, { wrapper });
        expect(screen.getByText("Halaman ini hanya menampilkan total pembelian. Persetujuan ada di Rekomendasi.")).toBeDefined();
        view.unmount();
        held.keys = new Set([PERMISSIONS.purchase.localRead]);
        render(<Panel rows={[legacy]} />, { wrapper });
        expect(screen.queryByText(/Halaman ini hanya menampilkan total pembelian/)).toBeNull();
        expect(screen.queryByRole("columnheader", { name: "Teralokasi" })).toBeNull();
    });

    test("a new-flow DRAFT row is never offered to the bulk WO approval (BR21)", () => {
        held.keys = new Set([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove]);
        render(<Panel rows={[revision]} />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        expect(screen.getByRole("group", { name: "Aksi kandidat terpilih" })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^Setujui \d+ WO$/ })).toBeNull();
    });

    test("AC28d UI: a 403 on the read shows the Alert 'Anda tidak punya akses' and no retry", () => {
        held.keys = new Set([PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localRead]);
        render(<Panel error errorValue={new ApiClientError(403, "Forbidden")} />, { wrapper });
        expect(screen.getByRole("alert").textContent).toContain("Anda tidak punya akses");
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
    });

    test("another read error keeps the retry button", () => {
        held.keys = new Set([PERMISSIONS.purchase.localRead]);
        render(<Panel error errorValue={new ApiClientError(500, "boom")} />, { wrapper });
        expect(screen.getByRole("button", { name: /coba lagi/i })).toBeDefined();
        expect(screen.queryByText("Anda tidak punya akses")).toBeNull();
    });
});
