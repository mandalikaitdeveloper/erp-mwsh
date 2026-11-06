/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
    BulkApproveBar,
    BulkApproveRowCheckbox,
    BulkApproveSelectAll,
} from "@/features/purchase/po/candidates/components/bulk-approve";
import {
    EMPTY_BULK_SELECTION,
    selectEligibleRows,
    summarizeBulkApprove,
    toggleBulkRow,
    type BulkApproveCandidate,
    type BulkApproveColumnState,
} from "@/features/purchase/po/candidates/candidates.bulk";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";

const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: permissionMock.has, hasAny: (keys: PermissionKey[]) => keys.some(permissionMock.has), hasAll: (keys: PermissionKey[]) => keys.every(permissionMock.has) }),
}));

const row = (id: number, category: BulkApproveCandidate["category"] = "LOCAL"): BulkApproveCandidate =>
    ({ key: `rm-${id}`, workOrderId: id, version: 1, category });

const stateOf = (selection: BulkApproveColumnState["selection"], failures = new Map<number, string>()): BulkApproveColumnState => ({
    selection, failures, viewCandidates: [], isPending: false, onToggle: vi.fn(), onSelectAll: vi.fn(), onDeselect: vi.fn(),
});

beforeEach(() => {
    permissionMock.has.mockReset();
    permissionMock.has.mockReturnValue(true);
});

describe("BulkApproveRowCheckbox (AC24)", () => {
    test("a row of another category is disabled while a selection exists", () => {
        const state = stateOf(toggleBulkRow(EMPTY_BULK_SELECTION, row(1, "LOCAL")));
        render(<BulkApproveRowCheckbox candidate={row(2, "IMPORT")} rowLabel="RM 2" state={state} />);
        const box = screen.getByRole("checkbox", { name: "Pilih RM 2 untuk approve" });
        expect(box.hasAttribute("disabled")).toBe(true);
        fireEvent.click(box);
        expect(state.onToggle).not.toHaveBeenCalled();
    });

    test("at 100 selected rows an unselected row is disabled and a selected row can still be unticked", () => {
        const full = selectEligibleRows(EMPTY_BULK_SELECTION, Array.from({ length: 100 }, (_, index) => row(index + 1)));
        const state = stateOf(full);
        const { rerender } = render(<BulkApproveRowCheckbox candidate={row(101)} rowLabel="RM 101" state={state} />);
        expect(screen.getByRole("checkbox", { name: "Pilih RM 101 untuk approve" }).hasAttribute("disabled")).toBe(true);
        rerender(<BulkApproveRowCheckbox candidate={row(1)} rowLabel="RM 1" state={state} />);
        const selected = screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" });
        expect(selected.hasAttribute("disabled")).toBe(false);
        fireEvent.click(selected);
        expect(state.onToggle).toHaveBeenCalledWith(row(1));
    });

    test("a row that is not eligible draws nothing", () => {
        const { container } = render(<BulkApproveRowCheckbox candidate={null} rowLabel="RM 1" state={stateOf(EMPTY_BULK_SELECTION)} />);
        expect(container.textContent).toBe("");
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("without the candidate-approve key of the row category there is no checkbox", () => {
        permissionMock.has.mockImplementation((perm) => perm !== PERMISSIONS.purchase.importCandidateApprove);
        render(<BulkApproveRowCheckbox candidate={row(1, "IMPORT")} rowLabel="RM 1" state={stateOf(EMPTY_BULK_SELECTION)} />);
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("a failed row shows its note next to the checkbox (AC25)", () => {
        const state = stateOf(toggleBulkRow(EMPTY_BULK_SELECTION, row(1)), new Map([[1, "Periode sudah di-finalize, reopen dulu"]]));
        render(<BulkApproveRowCheckbox candidate={row(1)} rowLabel="RM 1" state={state} />);
        expect(screen.getByRole("alert").textContent).toBe("Periode sudah di-finalize, reopen dulu");
    });
});

describe("BulkApproveRowCheckbox, SELF_APPROVAL (BR21)", () => {
    test("a SELF_APPROVAL failure from the response shows its message on the row that keeps its checkbox", () => {
        const message = "Pembuat Work Order Prodev tidak boleh meng-approve sendiri";
        const summary = summarizeBulkApprove({
            approved_count: 0,
            failed_count: 1,
            results: [{ work_order_id: 1, status: "FAILED", code: "SELF_APPROVAL", message, work_order: null }],
        });
        const state = stateOf(toggleBulkRow(EMPTY_BULK_SELECTION, row(1)), summary.failureById);
        render(<BulkApproveRowCheckbox candidate={row(1)} rowLabel="RM 1" state={state} />);
        expect(screen.getByRole("alert").textContent).toBe(message);
        expect(screen.getByRole("checkbox", { name: "Pilih RM 1 untuk approve" }).getAttribute("aria-checked")).toBe("true");
    });
});

describe("BulkApproveSelectAll (AC24, s2-F6)", () => {
    test("the first row is IMPORT without permission: select all still shows for LOCAL rows and takes only those", () => {
        permissionMock.has.mockImplementation((perm) => perm !== PERMISSIONS.purchase.importCandidateApprove);
        const state = { ...stateOf(EMPTY_BULK_SELECTION), viewCandidates: [row(1, "IMPORT"), row(2, "LOCAL"), row(3, "LOCAL")] };
        render(<BulkApproveSelectAll state={state} />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" }));
        expect(state.onSelectAll).toHaveBeenCalledWith([row(2, "LOCAL"), row(3, "LOCAL")]);
    });

    test("with a LOCAL selection it takes only LOCAL rows even when an IMPORT row comes first", () => {
        const state = { ...stateOf(toggleBulkRow(EMPTY_BULK_SELECTION, row(2, "LOCAL"))), viewCandidates: [row(1, "IMPORT"), row(2, "LOCAL")] };
        render(<BulkApproveSelectAll state={state} />);
        fireEvent.click(screen.getByRole("checkbox", { name: "Pilih semua Work Order untuk approve" }));
        expect(state.onDeselect).toHaveBeenCalledWith([row(2, "LOCAL")]);
    });

    test("no permission for any row category draws nothing", () => {
        permissionMock.has.mockReturnValue(false);
        render(<BulkApproveSelectAll state={{ ...stateOf(EMPTY_BULK_SELECTION), viewCandidates: [row(1, "IMPORT")] }} />);
        expect(screen.queryByRole("checkbox")).toBeNull();
    });
});

describe("BulkApproveBar (AC24)", () => {
    test("shows the count, and the limit note at 100 rows", () => {
        const full = selectEligibleRows(EMPTY_BULK_SELECTION, Array.from({ length: 100 }, (_, index) => row(index + 1)));
        render(<BulkApproveBar selection={full} isPending={false} onApprove={vi.fn()} onClear={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Approve terpilih (100)" })).toBeDefined();
        expect(screen.getByText("Maksimal 100 baris per approve")).toBeDefined();
    });

    test("no limit note below 100 rows", () => {
        render(<BulkApproveBar selection={toggleBulkRow(EMPTY_BULK_SELECTION, row(1))} isPending={false} onApprove={vi.fn()} onClear={vi.fn()} />);
        expect(screen.queryByText("Maksimal 100 baris per approve")).toBeNull();
    });

    test("is hidden for an empty selection and for a user without the key of the selection category", () => {
        const { container } = render(<BulkApproveBar selection={EMPTY_BULK_SELECTION} isPending={false} onApprove={vi.fn()} onClear={vi.fn()} />);
        expect(container.textContent).toBe("");
        permissionMock.has.mockImplementation((perm) => perm !== PERMISSIONS.purchase.localCandidateApprove);
        render(<BulkApproveBar selection={toggleBulkRow(EMPTY_BULK_SELECTION, row(1))} isPending={false} onApprove={vi.fn()} onClear={vi.fn()} />);
        expect(screen.queryByRole("button", { name: /Approve terpilih/ })).toBeNull();
    });

    test("a pending call disables both buttons so a second click cannot send again", () => {
        render(<BulkApproveBar selection={toggleBulkRow(EMPTY_BULK_SELECTION, row(1))} isPending onApprove={vi.fn()} onClear={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Menyetujui..." }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Batal pilih" }).hasAttribute("disabled")).toBe(true);
    });
});
