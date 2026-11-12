/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

vi.mock("@/features/inventory/issuance/fg/components/form/fg-picker", () => ({
    FgPicker: ({ value, onChange }: { value: string; onChange: (slug: string) => void }) => (
        <select aria-label="Produk FG" value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="fg-perfume-01">PRF-01 - Parfum Flamboyan</option>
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

vi.mock("@/features/inventory/issuance/fg/use.issuance", () => ({
    useActionIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
}));

import { LockDialog } from "@/features/inventory/issuance/fg/components/form/lock-dialog";
import * as issuanceHooks from "@/features/inventory/issuance/fg/use.issuance";

describe("LockDialog", () => {
    const mutateAsync = vi.fn();
    const onOpenChange = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mutateAsync.mockResolvedValue({ affected: 2 });
        vi.mocked(issuanceHooks.useActionIssuance).mockReturnValue({
            lock: { mutateAsync, isPending: false },
        } as never);
        vi.mocked(issuanceHooks.useActiveChannels).mockReturnValue({
            options: [{ value: "OFFLINE", label: "Offline" }],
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
                presetFgSlug="fg-perfume-01"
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
                presetFgSlug="fg-perfume-01"
                defaultPeriod={{ year: 2026, month: 7 }}
                defaultChannelCode="OFFLINE"
            />,
        );

        fireEvent.change(screen.getByRole("combobox", { name: "Channel" }), {
            target: { value: "" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        await waitFor(() => {
            expect(mutateAsync).toHaveBeenCalledWith({
                fg_slug: "fg-perfume-01",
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
                presetFgSlug="fg-perfume-01"
                defaultPeriod={{ year: 2026, month: 7 }}
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

        expect(await screen.findByText(message)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
