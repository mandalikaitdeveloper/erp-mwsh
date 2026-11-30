/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

vi.mock("@/features/inventory/issuance/rm/components/form/rm-issuance-picker", () => ({
    RmIssuancePicker: ({ value, onChange }: { value: string; onChange: (slug: string) => void }) => (
        <select aria-label="Material RM" value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="rm-alkohol-01">RM-001 - Alkohol 96%</option>
        </select>
    ),
}));

vi.mock("@/components/ui/form/month-picker", () => ({
    MonthPicker: ({ value, max }: { value: { month: number; year: number }; max?: { month: number; year: number } }) => (
        <span data-testid="month-picker" data-max={max ? `${max.month}/${max.year}` : ""}>{value.month}/{value.year}</span>
    ),
}));

vi.mock("@/components/ui/form/select", () => ({
    SelectFilter: ({
        value,
        onChange,
        options,
    }: {
        value?: string | number | null;
        onChange: (value: string | number) => void;
        options: Array<{ value: string | number; label: string }>;
    }) => (
        <select
            aria-label="Channel"
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value)}
        >
            {options.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
            ))}
        </select>
    ),
}));

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useActionRMIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
}));

import { LockDialog } from "@/features/inventory/issuance/rm/components/form/lock-dialog";
import * as issuanceHooks from "@/features/inventory/issuance/rm/use.issuance";

describe("RMLockDialog", () => {
    const mutateAsync = vi.fn();
    const onOpenChange = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mutateAsync.mockResolvedValue({ affected: 2 });
        vi.mocked(issuanceHooks.useActionRMIssuance).mockReturnValue({
            lock: { mutateAsync, isPending: false },
        } as never);
        vi.mocked(issuanceHooks.useActiveChannels).mockReturnValue({
            options: [{ value: "WEB", label: "Web" }],
            isLoading: false,
            isError: false,
        });
    });

    test("caps the period picker at the latest closed period", () => {
        const latest = latestClosedPeriod();
        render(
            <LockDialog
                open={true}
                onOpenChange={onOpenChange}
                presetRmSlug="rm-alkohol-01"
                defaultPeriod={{ year: 2026, month: 7 }}
            />,
        );

        expect(screen.getByTestId("month-picker").getAttribute("data-max")).toBe(`${latest.month}/${latest.year}`);
    });

    test("submits period-wide lock without channel_code", async () => {
        render(
            <LockDialog
                open={true}
                onOpenChange={onOpenChange}
                presetRmSlug="rm-alkohol-01"
                defaultPeriod={{ year: 2026, month: 7 }}
                defaultChannelCode="WEB"
            />,
        );

        fireEvent.change(screen.getByRole("combobox", { name: "Channel" }), {
            target: { value: "" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => {
            expect(mutateAsync).toHaveBeenCalledWith({
                rm_slug: "rm-alkohol-01",
                year: 2026,
                month: 7,
                channel_code: undefined,
                action: "lock",
            });
        });
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test.each([
        [new ApiClientError(409, "Pengeluaran sudah terkunci"), "Pengeluaran sudah terkunci"],
        [new ApiClientError(500, "Server gagal mengunci"), "Server gagal mengunci"],
        [new TypeError("Failed to fetch"), "Terjadi kesalahan"],
    ])("shows a dialog alert for non-field errors", async (error, message) => {
        mutateAsync.mockRejectedValueOnce(error);
        render(
            <LockDialog
                open={true}
                onOpenChange={onOpenChange}
                presetRmSlug="rm-alkohol-01"
                defaultPeriod={{ year: 2026, month: 7 }}
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        expect(await screen.findByText(message)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test.each(["lock", "unlock"] as const)("AC28: a 409 RM_ISSUANCE_DISABLED on %s closes the dialog and shows no dialog alert", async (action) => {
        mutateAsync.mockRejectedValueOnce(
            new ApiClientError(409, "RM Issuance nonaktif karena FG Forecast aktif", { success: false, code: "RM_ISSUANCE_DISABLED" }),
        );
        render(
            <LockDialog
                open={true}
                onOpenChange={onOpenChange}
                presetRmSlug="rm-alkohol-01"
                defaultPeriod={{ year: 2026, month: 7 }}
            />,
        );

        if (action === "unlock") fireEvent.click(screen.getByRole("button", { name: /Buka Kunci/ }));
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ action }));
        expect(screen.queryByText("RM Issuance nonaktif karena FG Forecast aktif")).toBeNull();
    });
});
