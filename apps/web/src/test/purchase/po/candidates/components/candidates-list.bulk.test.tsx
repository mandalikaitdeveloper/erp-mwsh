/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import { notificationAtom } from "@/shared/store";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { bulkApproveResponse, bulkApproveResult } from "../../fixtures";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields } from "../item-fixtures";

// wo-single-approval AC24, AC25, AC46 through the real hooks and the shared dialog; only the service below them is mocked (FQ03).
vi.mock("@/features/purchase/po/candidates/candidates.service");
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));
const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: permissionMock.has, hasAny: (keys: PermissionKey[]) => keys.some(permissionMock.has), hasAll: (keys: PermissionKey[]) => keys.every(permissionMock.has) }),
}));
const apiFetchMock = vi.mocked(candidatesService.approveCandidateWorkOrderBulk);

let jotai = createStore();
function Wrapper({ children }: { children: ReactNode }) {
    return <Provider store={jotai}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{children}</QueryClientProvider></Provider>;
}

const candidate = (id: number, patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}): ResponsePurchaseRmCandidateBucketDTO => ({
    ...itemFields(`rm-${id}`, `RM ${id}`, `RM-${id}`),
    month: 8, year: 2026, approved_qty: 100,
    work_order_id: id, work_order_version: 1,
    work_order_released: true, work_order_status: "DRAFT", work_order_quantity: 100, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
    ...patch,
});

const onPrintSelected = vi.fn();
function Screen({ rows, viewKey = "2026-8" }: { rows: ResponsePurchaseRmCandidateBucketDTO[]; viewKey?: string }) {
    return <RmCandidatesList scope="LOCAL" viewKey={viewKey} title="RM Local" subtitle="Daftar" data={rows} isLoading={false} isError={false} refetch={() => undefined}
        readPerm={PERMISSIONS.purchase.localRead} createPerm={PERMISSIONS.purchase.localWrite} onPrintSelected={onPrintSelected} />;
}

const rowOf = (name: string): HTMLElement => {
    const row = screen.getByText(name, { exact: true }).closest("tr");
    if (!row) throw new Error(`row ${name} missing`);
    return row;
};
const rowCheckbox = (name: string) => within(rowOf(name)).getByRole("checkbox");
const toolbar = () => within(screen.getByRole("group", { name: "Aksi kandidat terpilih" }));
const dialog = () => screen.getByRole("dialog", { name: "Konfirmasi persetujuan Work Order" });
const nextPage = () => {
    const button = document.querySelector(".lucide-chevron-right")?.closest("button");
    if (!button) throw new Error("next page button missing");
    fireEvent.click(button);
};

beforeEach(() => {
    jotai = createStore();
    apiFetchMock.mockReset();
    onPrintSelected.mockReset();
    permissionMock.has.mockReset();
    permissionMock.has.mockReturnValue(true);
});

describe("Purchase Draft shared selection (AC24, AC25, AC46)", () => {
    test("one selection column on every row, no separate Pilih Approve column", () => {
        render(<Screen rows={[candidate(1), candidate(2, { work_order_status: "APPROVED" })]} />, { wrapper: Wrapper });
        expect(screen.getAllByRole("checkbox", { name: "Select row" })).toHaveLength(2);
        expect(screen.queryByRole("columnheader", { name: /Pilih Approve/ })).toBeNull();
        expect(screen.queryByRole("group", { name: "Aksi kandidat terpilih" })).toBeNull();
    });

    test("the toolbar shows the count, Cetak terpilih, Setujui n WO, and Batal pilih", () => {
        render(<Screen rows={[candidate(1), candidate(2), candidate(3, { work_order_status: "APPROVED" })]} />, { wrapper: Wrapper });
        fireEvent.click(rowCheckbox("RM 1"));
        fireEvent.click(rowCheckbox("RM 2"));
        fireEvent.click(rowCheckbox("RM 3"));
        expect(toolbar().getByText("3 dipilih")).toBeDefined();
        expect(toolbar().getByRole("button", { name: /Cetak terpilih/ })).toBeDefined();
        expect(toolbar().getByRole("button", { name: "Setujui 2 WO" })).toBeDefined();
        fireEvent.click(toolbar().getByRole("button", { name: "Batal pilih" }));
        expect(screen.queryByRole("group", { name: "Aksi kandidat terpilih" })).toBeNull();
    });

    test("Cetak terpilih passes exactly the selected rows (AC46)", () => {
        const rows = [candidate(1), candidate(2), candidate(3), candidate(4)];
        render(<Screen rows={rows} />, { wrapper: Wrapper });
        for (const name of ["RM 1", "RM 2", "RM 4"]) fireEvent.click(rowCheckbox(name));
        fireEvent.click(toolbar().getByRole("button", { name: /Cetak terpilih/ }));
        expect(onPrintSelected).toHaveBeenCalledWith([rows[0], rows[1], rows[3]]);
    });

    test("a user without candidate-approve keeps print and selection but gets no Setujui action", () => {
        permissionMock.has.mockImplementation((perm) => perm !== PERMISSIONS.purchase.localCandidateApprove);
        render(<Screen rows={[candidate(1)]} />, { wrapper: Wrapper });
        fireEvent.click(rowCheckbox("RM 1"));
        expect(toolbar().getByRole("button", { name: /Cetak terpilih/ })).toBeDefined();
        expect(toolbar().queryByRole("button", { name: /Setujui|Tinjau/ })).toBeNull();
    });

    test("the selection stays across pages and counts in the toolbar", () => {
        const rows = Array.from({ length: 30 }, (_, i) => candidate(i + 1));
        render(<Screen rows={rows} />, { wrapper: Wrapper });
        fireEvent.click(rowCheckbox("RM 1"));
        nextPage();
        fireEvent.click(rowCheckbox("RM 26"));
        expect(toolbar().getByText("2 dipilih")).toBeDefined();
        expect(toolbar().getByRole("button", { name: "Setujui 2 WO" })).toBeDefined();
    });

    test("a search or status change clears the selection", () => {
        render(<Screen rows={[candidate(1), candidate(2)]} />, { wrapper: Wrapper });
        fireEvent.click(rowCheckbox("RM 1"));
        fireEvent.change(screen.getByRole("textbox", { name: "Cari kebutuhan dari WO" }), { target: { value: "RM" } });
        expect(screen.queryByRole("group", { name: "Aksi kandidat terpilih" })).toBeNull();
    });

    test("a period change (viewKey) clears the selection", () => {
        const { rerender } = render(<Screen rows={[candidate(1)]} />, { wrapper: Wrapper });
        fireEvent.click(rowCheckbox("RM 1"));
        rerender(<Screen rows={[candidate(1)]} viewKey="2026-9" />);
        expect(screen.queryByRole("group", { name: "Aksi kandidat terpilih" })).toBeNull();
    });

    test("2 approved + 1 failed: toast, approved rows leave the selection, the failed row keeps its note", async () => {
        apiFetchMock.mockResolvedValueOnce(bulkApproveResponse([bulkApproveResult(1, true), bulkApproveResult(2, true), bulkApproveResult(3, false)]));
        render(<Screen rows={[candidate(1), candidate(2), candidate(3)]} />, { wrapper: Wrapper });
        for (const name of ["RM 1", "RM 2", "RM 3"]) fireEvent.click(rowCheckbox(name));
        fireEvent.click(toolbar().getByRole("button", { name: "Setujui 3 WO" }));
        fireEvent.click(within(dialog()).getByRole("button", { name: "Setujui 3 WO" }));
        await waitFor(() => expect(jotai.get(notificationAtom).message).toBe("2 disetujui, 1 gagal"));
        expect(apiFetchMock.mock.calls).toEqual([["LOCAL", { rows: [1, 2, 3].map((id) => ({ work_order_id: id, expected_version: 1 })) }]]);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(toolbar().getByText("1 dipilih")).toBeDefined();
        expect(rowCheckbox("RM 3").getAttribute("aria-checked")).toBe("true");
        expect(within(rowOf("RM 3")).getByRole("alert").textContent).toBe(bulkApproveResult(3, false).message);
    });
});
