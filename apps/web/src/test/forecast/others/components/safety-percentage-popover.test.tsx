// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

// <Can> membaca usePermissions — pola mock yang sama dipakai seluruh test komponen
// forecast RM (lihat columns.test.tsx, work-order-dialog.test.tsx).
const hasPermission = vi.fn(() => true);
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: hasPermission, hasAny: () => true }),
}));

const savePercentage = vi.fn();
const saveBase = vi.fn();
vi.mock("@/features/forecast/others/use.others", () => ({
    useFormForecastOthersSafetyPercentage: () => ({ mutate: savePercentage, isPending: false }),
    useFormForecastOthersManualUpdate: () => ({ mutate: saveBase, isPending: false }),
}));

import { SafetyPercentagePopover } from "@/features/forecast/others/components/safety-percentage-popover";
import { BaseForecastDialog } from "@/features/forecast/others/components/base-forecast-dialog";

const row = {
    rm_slug: "box-kemasan",
    rm_name: "Box Kemasan",
    safety_percentage: 25,
} as ResponseForecastRmDTO;

describe("SafetyPercentagePopover", () => {
    test("base forecast shows an error instead of silently ignoring a negative value", () => {
        saveBase.mockClear();
        render(<BaseForecastDialog target={{ row: { ...row, monthly_data: [] }, month: 9, year: 2026 }} onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Nilai base forecast"), { target: { value: "-1" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(screen.getByRole("alert").textContent).toContain("0 atau lebih");
        expect(saveBase).not.toHaveBeenCalled();
    });
    test("shows an inline error and does not save an out-of-range percentage", async () => {
        hasPermission.mockReturnValue(true);
        savePercentage.mockClear();
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        fireEvent.click(screen.getByRole("button", { name: /ubah % safety/i }));
        fireEvent.change(await screen.findByLabelText("Nilai % Safety"), { target: { value: "1500" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(screen.getByRole("alert").textContent).toContain("999.99");
        expect(savePercentage).not.toHaveBeenCalled();
    });
    test("shows the stored percentage", () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        expect(screen.getByText("25.0%")).toBeTruthy();
    });

    test("renders a read-only value without the adjust permission", () => {
        hasPermission.mockReturnValue(false);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        expect(screen.getByText("25.0%")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /ubah % safety/i })).toBeNull();
    });

    test("shows the formula with N from the forecast settings", async () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={6} />);
        fireEvent.click(screen.getByRole("button", { name: /ubah % safety/i }));
        // N harus berasal dari prop (Pengaturan Forecast), bukan angka hardcoded.
        expect(await screen.findByText(/Total Pemakaian 6 bulan/)).toBeTruthy();
    });

    test("converts the input to a number before calling the mutation", async () => {
        hasPermission.mockReturnValue(true);
        render(<SafetyPercentagePopover row={row} safetyWindowMonths={4} />);
        fireEvent.click(screen.getByRole("button", { name: /ubah % safety/i }));
        fireEvent.change(await screen.findByLabelText("Nilai % Safety"), { target: { value: "30" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(savePercentage).toHaveBeenCalledWith(
            { rm_slug: "box-kemasan", safety_percentage: 30 },
            expect.anything(),
        );
    });
});
