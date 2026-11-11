/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ResponseDiscontinueWorkOrderSaveDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { PERIOD } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({ useSave: vi.fn(), mutate: vi.fn() }));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", () => ({
    useActionDiscontinueWorkOrderSave: mocks.useSave,
}));

import { WorkOrderSaveDialog } from "@/features/forecast/discontinue/components/work-order-save-dialog";

const state = (overrides: { data?: ResponseDiscontinueWorkOrderSaveDTO; isPending?: boolean } = {}) => ({
    mutate: mocks.mutate,
    isPending: false,
    data: undefined,
    ...overrides,
});

afterEach(() => vi.resetAllMocks());

describe("WorkOrderSaveDialog", () => {
    it("opens one idempotency key lifecycle per mount and saves the period on confirm", () => {
        mocks.useSave.mockReturnValue(state());
        const onClose = vi.fn();

        render(<WorkOrderSaveDialog period={PERIOD} onClose={onClose} />);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(mocks.useSave.mock.calls[0]).toEqual([true]);
        expect(mocks.mutate.mock.calls).toEqual([[PERIOD]]);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("disables both buttons while the save runs", () => {
        mocks.useSave.mockReturnValue(state({ isPending: true }));

        render(<WorkOrderSaveDialog period={PERIOD} onClose={vi.fn()} />);

        expect(screen.getByRole("button", { name: "Menyimpan..." })).toHaveProperty("disabled", true);
        expect(screen.getByRole("button", { name: "Batal" })).toHaveProperty("disabled", true);
    });

    it("lists the counts and the skipped RM with their reason", () => {
        mocks.useSave.mockReturnValue(state({
            data: { created: 2, updated: 1, deleted: 0, skipped: [{ rm_slug: "rm-a", code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" }, { rm_slug: "rm-b", code: "RM_PERIOD_FINALIZED" }], replayed: false },
        }));

        render(<WorkOrderSaveDialog period={PERIOD} onClose={vi.fn()} />);

        expect(screen.getByText("2 dibuat, 1 diperbarui, 0 dihapus, 2 dilewati.")).toBeTruthy();
        expect(screen.getByText("rm-a: Work Order sudah dialokasikan ke PO")).toBeTruthy();
        expect(screen.getByText("rm-b: Periode RM sudah difinalisasi")).toBeTruthy();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("tells the user that a replay returned the first result", () => {
        mocks.useSave.mockReturnValue(state({ data: { created: 1, updated: 0, deleted: 0, skipped: [], replayed: true } }));

        render(<WorkOrderSaveDialog period={PERIOD} onClose={vi.fn()} />);

        expect(screen.getByRole("status").textContent).toContain("sudah tersimpan sebelumnya");
    });
});
