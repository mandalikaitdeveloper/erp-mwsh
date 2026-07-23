/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/features/inventory/fg/issuance/channel/use.channel", () => ({
    useFormIssuanceChannel: vi.fn(),
}));

import { ChannelFormDialog } from "@/features/inventory/fg/issuance/channel/components/channel-form-dialog";
import * as channelHooks from "@/features/inventory/fg/issuance/channel/use.channel";

describe("ChannelFormDialog", () => {
    const createMutateAsync = vi.fn();
    const updateMutateAsync = vi.fn();
    const onOpenChange = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(channelHooks.useFormIssuanceChannel).mockReturnValue({
            create: { mutateAsync: createMutateAsync, isPending: false },
            update: { mutateAsync: updateMutateAsync, isPending: false },
        } as never);
    });

    test.each([
        [new ApiClientError(409, "Channel masih digunakan"), "Channel masih digunakan"],
        [new ApiClientError(500, "Server gagal menyimpan channel"), "Server gagal menyimpan channel"],
        [new TypeError("Failed to fetch"), "Terjadi kesalahan"],
    ])("shows a dialog alert for non-field errors", async (error, message) => {
        createMutateAsync.mockRejectedValueOnce(error);
        render(<ChannelFormDialog channel={null} open={true} onOpenChange={onOpenChange} />);

        fireEvent.change(screen.getByPlaceholderText("OFFLINE"), { target: { value: "ONLINE" } });
        fireEvent.change(screen.getByPlaceholderText("Offline"), { target: { value: "Online" } });
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

        expect((await screen.findByRole("alert")).textContent).toContain(message);
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("pre-fills the real channel data passed via props, not a separately-paginated list lookup", async () => {
        const channel = {
            id: 42, code: "PAGE2", name: "Channel Halaman 2", is_active: false,
            created_at: new Date("2026-01-01"),
        };
        render(<ChannelFormDialog channel={channel} open={true} onOpenChange={onOpenChange} />);

        expect(await screen.findByDisplayValue("PAGE2")).toBeTruthy();
        expect(screen.getByDisplayValue("Channel Halaman 2")).toBeTruthy();
        expect(screen.getByRole("checkbox", { name: "Aktif" }).getAttribute("aria-checked")).toBe("false");

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await screen.findByRole("button", { name: "Simpan" });
        expect(updateMutateAsync).toHaveBeenCalledWith({
            id: 42,
            body: { name: "Channel Halaman 2", is_active: false },
        });
    });
});
