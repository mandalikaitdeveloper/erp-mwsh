/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

vi.mock("@/features/inventory/issuance/rm/components/form/rm-issuance-picker", () => ({
    RmIssuancePicker: ({ value, onChange }: { value: string; onChange: (slug: string) => void }) => (
        <select data-testid="rm-picker" value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pilih material RM</option>
            <option value="rm-alkohol-01">RM-001 — Alkohol 96%</option>
        </select>
    ),
}));

vi.mock("@/features/inventory/issuance/rm/use.issuance", () => ({
    useFormRMIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
    useRMIssuanceRekap: vi.fn(),
}));

vi.mock("@/components/ui/form/month-picker", () => ({
    MonthPicker: ({ value, onChange, max }: { value: { month: number; year: number }; onChange: (v: { month: number; year: number }) => void; max?: { month: number; year: number } }) => (
        <input
            data-testid="month-picker"
            data-max={max ? `${max.month}-${max.year}` : ""}
            defaultValue={`${value.month}-${value.year}`}
            onChange={(e) => {
                const [m, y] = e.target.value.split("-").map(Number);
                onChange({ month: m!, year: y! });
            }}
        />
    ),
}));

import { BulkSaveDialog } from "@/features/inventory/issuance/rm/components/form/bulk-save-dialog";
import * as issuanceHooks from "@/features/inventory/issuance/rm/use.issuance";

const defaultPeriod = { year: 2026, month: 7 };
const onOpenChange = vi.fn();

describe("RMBulkSaveDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(issuanceHooks.useActiveChannels).mockReturnValue({
            options: [
                { value: "WEB", label: "Web" },
                { value: "OFFLINE", label: "Offline" },
            ],
            isLoading: false,
            isError: false,
        });
        vi.mocked(issuanceHooks.useRMIssuanceRekap).mockReturnValue({
            data: undefined,
            isLoading: false,
        } as never);
    });

    test("caps the period picker at the latest closed period", () => {
        const latest = latestClosedPeriod();
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );
        expect(screen.getByTestId("month-picker").getAttribute("data-max")).toBe(`${latest.month}-${latest.year}`);
    });

    test("renders dialog title when open", () => {
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );
        expect(screen.getByText("Catat Pengeluaran RM")).toBeTruthy();
    });

    test("does not render dialog content when closed", () => {
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={false} onOpenChange={onOpenChange} presetRmSlug={undefined} defaultPeriod={defaultPeriod} />,
        );
        expect(screen.queryByText("Catat Pengeluaran RM")).toBeNull();
    });

    test("does not submit untouched blank channel rows", async () => {
        const saveBulk = { mutateAsync: vi.fn(), isPending: false };
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );

        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => {
            expect(screen.getByText("Ubah minimal satu qty channel.")).toBeTruthy();
        });
        expect(saveBulk.mutateAsync).not.toHaveBeenCalled();
    });

    test("hydrates existing quantities for the selected RM and period", async () => {
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);
        vi.mocked(issuanceHooks.useRMIssuanceRekap).mockReturnValue({
            data: {
                items: [{
                    rm_slug: "rm-alkohol-01",
                    rm_barcode: "RM-001",
                    rm_name: "Alkohol 96%",
                    rm_unit: "L",
                    channels: [
                        { channel_code: "WEB", channel_name: "Web", qty: 12.5 },
                        { channel_code: "OFFLINE", channel_name: "Offline", qty: 7 },
                    ],
                    total_qty: 19.5,
                    locked_at: null,
                    locked_by: null,
                }],
                total: 1,
                year: 2026,
                month: 7,
            },
            isLoading: false,
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );

        await waitFor(() => {
            expect(screen.getAllByRole("spinbutton").map((input) => (input as HTMLInputElement).value)).toEqual(["12.5", "7"]);
        });
        expect(issuanceHooks.useRMIssuanceRekap).toHaveBeenCalledWith(expect.objectContaining({
            rm_slug: "rm-alkohol-01",
            year: 2026,
            month: 7,
        }));
    });

    test("submits changed quantity and closes dialog", async () => {
        const saveBulk = { mutateAsync: vi.fn().mockResolvedValue({ channels: [], updated: 1 }), isPending: false };
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );

        const qtyInput = screen.getAllByRole("spinbutton")[0]!;
        fireEvent.change(qtyInput, { target: { value: "10.5" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => {
            expect(saveBulk.mutateAsync).toHaveBeenCalled();
        });
        await waitFor(() => {
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
    });

    test("displays field errors via handleApiFormError on API 400", async () => {
        const apiError = new ApiClientError(400, "Validation failed", {
            details: [{ path: ["rm_slug"], message: "Raw material harus dipilih" }],
        });
        const saveBulk = { mutateAsync: vi.fn().mockRejectedValue(apiError), isPending: false };
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );

        const qtyInput = screen.getAllByRole("spinbutton")[0]!;
        fireEvent.change(qtyInput, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => {
            expect(screen.getByText("Raw material harus dipilih")).toBeTruthy();
        });
    });

    test.each([
        [new ApiClientError(409, "Data pengeluaran terkunci"), "Data pengeluaran terkunci"],
        [new ApiClientError(500, "Server gagal menyimpan"), "Server gagal menyimpan"],
        [new TypeError("Failed to fetch"), "Terjadi kesalahan"],
    ])("shows a dialog alert for non-field errors", async (error, message) => {
        const saveBulk = { mutateAsync: vi.fn().mockRejectedValue(error), isPending: false };
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );

        fireEvent.change(screen.getAllByRole("spinbutton")[0]!, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        expect(await screen.findByText(message)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("AC28: a 409 RM_ISSUANCE_DISABLED closes the dialog and shows no dialog alert (the page turns into the info page)", async () => {
        const disabled = new ApiClientError(409, "RM Issuance nonaktif karena FG Forecast aktif", { success: false, code: "RM_ISSUANCE_DISABLED" });
        const saveBulk = { mutateAsync: vi.fn().mockRejectedValue(disabled), isPending: false };
        vi.mocked(issuanceHooks.useFormRMIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetRmSlug="rm-alkohol-01" defaultPeriod={defaultPeriod} />,
        );
        fireEvent.change(screen.getAllByRole("spinbutton")[0]!, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(screen.queryByText("RM Issuance nonaktif karena FG Forecast aktif")).toBeNull();
    });
});
