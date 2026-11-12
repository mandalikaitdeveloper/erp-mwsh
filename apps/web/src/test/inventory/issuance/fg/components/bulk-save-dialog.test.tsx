/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";

vi.mock("@/features/inventory/issuance/fg/components/form/fg-picker", () => ({
    FgPicker: ({ value, onChange }: { value: string; onChange: (slug: string) => void }) => (
        <select data-testid="fg-picker" value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">Pilih produk FG</option>
            <option value="fg-perfume-01">PRF-01 — Parfum Flamboyan</option>
        </select>
    ),
}));

vi.mock("@/features/inventory/issuance/fg/use.issuance", () => ({
    useFormIssuance: vi.fn(),
    useActiveChannels: vi.fn(),
    useIssuanceRekap: vi.fn(),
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

import { BulkSaveDialog } from "@/features/inventory/issuance/fg/components/form/bulk-save-dialog";
import * as issuanceHooks from "@/features/inventory/issuance/fg/use.issuance";

const defaultPeriod = { year: 2026, month: 7 };
const onOpenChange = vi.fn();

describe("BulkSaveDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(issuanceHooks.useActiveChannels).mockReturnValue({
            options: [
                { value: "OFFLINE", label: "Offline" },
                { value: "ONLINE", label: "Online" },
            ],
            isLoading: false,
            isError: false,
        });
        vi.mocked(issuanceHooks.useIssuanceRekap).mockReturnValue({
            data: undefined,
            isLoading: false,
        } as never);
    });

    test("caps the period picker at the latest closed period", () => {
        const latest = latestClosedPeriod();
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );
        expect(screen.getByTestId("month-picker").getAttribute("data-max")).toBe(`${latest.month}-${latest.year}`);
    });

    test("renders dialog title when open", () => {
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );
        expect(screen.getByText("Catat Pengeluaran FG")).toBeTruthy();
    });

    test("does not render dialog content when closed", () => {
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);

        render(
            <BulkSaveDialog open={false} onOpenChange={onOpenChange} presetFgSlug={undefined} defaultPeriod={defaultPeriod} />,
        );
        expect(screen.queryByText("Catat Pengeluaran FG")).toBeNull();
    });

    test("does not submit untouched blank channel rows", async () => {
        const saveBulk = { mutateAsync: vi.fn(), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => {
            expect(screen.getByText("Ubah minimal satu qty channel.")).toBeTruthy();
        });
        expect(saveBulk.mutateAsync).not.toHaveBeenCalled();
    });

    test("hydrates existing quantities for the selected FG and period", async () => {
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({
            saveBulk: { mutateAsync: vi.fn(), isPending: false },
        } as never);
        vi.mocked(issuanceHooks.useIssuanceRekap).mockReturnValue({
            data: {
                items: [{
                    fg_slug: "fg-perfume-01",
                    fg_code: "PRF-01",
                    fg_name: "Parfum Flamboyan",
                    fg_size: 100,
                    channels: [
                        { channel_code: "OFFLINE", channel_name: "Offline", qty: 12 },
                        { channel_code: "ONLINE", channel_name: "Online", qty: 7 },
                    ],
                    total_qty: 19,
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
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        await waitFor(() => {
            expect(screen.getAllByRole("spinbutton").map((input) => (input as HTMLInputElement).value)).toEqual(["12", "7"]);
        });
        expect(issuanceHooks.useIssuanceRekap).toHaveBeenCalledWith(expect.objectContaining({
            fg_slug: "fg-perfume-01",
            year: 2026,
            month: 7,
        }));
    });

    test("submits a dirty existing quantity changed to zero without untouched rows", async () => {
        const saveBulk = { mutateAsync: vi.fn().mockResolvedValue({ channels: [], updated: 1 }), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);
        vi.mocked(issuanceHooks.useIssuanceRekap).mockReturnValue({
            data: {
                items: [{
                    fg_slug: "fg-perfume-01",
                    channels: [{ channel_code: "OFFLINE", channel_name: "Offline", qty: 12 }],
                }],
                total: 1,
                year: 2026,
                month: 7,
            },
            isLoading: false,
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        const [offlineInput] = await screen.findAllByRole("spinbutton");
        await waitFor(() => expect((offlineInput as HTMLInputElement).value).toBe("12"));
        fireEvent.change(offlineInput!, { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => expect(saveBulk.mutateAsync).toHaveBeenCalledWith({
            fg_slug: "fg-perfume-01",
            year: 2026,
            month: 7,
            channels: [{ channel_code: "OFFLINE", qty: 0 }],
        }));
    });

    test("shows an inactive existing channel but excludes it from submission", async () => {
        const saveBulk = { mutateAsync: vi.fn().mockResolvedValue({ channels: [], updated: 1 }), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);
        vi.mocked(issuanceHooks.useIssuanceRekap).mockReturnValue({
            data: {
                items: [{
                    fg_slug: "fg-perfume-01",
                    channels: [{ channel_code: "LEGACY", channel_name: "Legacy", qty: 5 }],
                }],
                total: 1,
                year: 2026,
                month: 7,
            },
            isLoading: false,
        } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        expect(await screen.findByText("Legacy")).toBeTruthy();
        expect(screen.getByText("Nonaktif")).toBeTruthy();
        const inputs = screen.getAllByRole("spinbutton");
        expect((inputs.find((input) => (input as HTMLInputElement).value === "5") as HTMLInputElement).disabled).toBe(true);

        fireEvent.change(inputs[0]!, { target: { value: "3" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => expect(saveBulk.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
            channels: [{ channel_code: "OFFLINE", qty: 3 }],
        })));
    });

    test("calls saveBulk on valid submit and closes dialog", async () => {
        const saveBulk = { mutateAsync: vi.fn().mockResolvedValue({ channels: [], updated: 1 }), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        const qtyInput = screen.getAllByRole("spinbutton")[0]!;
        fireEvent.change(qtyInput, { target: { value: "10" } });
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
            details: [{ path: ["fg_slug"], message: "Produk FG harus dipilih" }],
        });
        const saveBulk = { mutateAsync: vi.fn().mockRejectedValue(apiError), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        const qtyInput = screen.getAllByRole("spinbutton")[0]!;
        fireEvent.change(qtyInput, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        await waitFor(() => {
            expect(screen.getByText("Produk FG harus dipilih")).toBeTruthy();
        });
    });

    test.each([
        [new ApiClientError(409, "Data pengeluaran terkunci"), "Data pengeluaran terkunci"],
        [new ApiClientError(500, "Server gagal menyimpan"), "Server gagal menyimpan"],
        [new TypeError("Failed to fetch"), "Terjadi kesalahan"],
    ])("shows a dialog alert for non-field errors", async (error, message) => {
        const saveBulk = { mutateAsync: vi.fn().mockRejectedValue(error), isPending: false };
        vi.mocked(issuanceHooks.useFormIssuance).mockReturnValue({ saveBulk } as never);

        render(
            <BulkSaveDialog open={true} onOpenChange={onOpenChange} presetFgSlug="fg-perfume-01" defaultPeriod={defaultPeriod} />,
        );

        fireEvent.change(screen.getAllByRole("spinbutton")[0]!, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        expect(await screen.findByText(message)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
