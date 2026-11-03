/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const createMock = vi.fn();
const updateMock = vi.fn();

vi.mock("@/features/forecast/rm/use.buffer", () => ({
    useFormForecastBuffer: () => ({
        create: { mutateAsync: createMock, isPending: false },
        update: { mutateAsync: updateMock, isPending: false },
    }),
}));

import { BufferFormDialog } from "@/features/forecast/settings/components/buffer-form-dialog";

function renderDialog(ui: ReactNode) {
    const store = createStore();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
        </JotaiProvider>,
    );
    return { store };
}

const buffer = {
    id: 4,
    name: "Normal",
    percentage: 10,
    is_active: true,
    created_by: null,
    updated_by: null,
    created_at: new Date("2026-11-03T00:00:00Z"),
    updated_at: new Date("2026-11-03T00:00:00Z"),
};

const fill = (name: string, percentage: string) => {
    fireEvent.change(screen.getByLabelText(/Nama/i), { target: { value: name } });
    fireEvent.change(screen.getByLabelText(/Buffer \(%\)/i), { target: { value: percentage } });
};

describe("BufferFormDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test("shows the activation helper text", () => {
        renderDialog(<BufferFormDialog open onOpenChange={vi.fn()} />);

        expect(screen.getByText("Tambah Buffer Forecast RM")).toBeTruthy();
        expect(screen.getByText("Buffer aktif lain akan dinonaktifkan.")).toBeTruthy();
    });

    test("create sends the converted body and closes the dialog", async () => {
        createMock.mockResolvedValueOnce({ id: 9 });
        const onOpenChange = vi.fn();
        renderDialog(<BufferFormDialog open onOpenChange={onOpenChange} />);

        fill("Lebaran", "25,5");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(createMock).toHaveBeenCalledWith({ name: "Lebaran", percentage: 25.5, is_active: false }),
        );
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("edit sends PATCH body with the buffer id", async () => {
        updateMock.mockResolvedValueOnce({ id: 4 });
        renderDialog(<BufferFormDialog open onOpenChange={vi.fn()} initialData={buffer} />);

        fill("Normal baru", "12");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(updateMock).toHaveBeenCalledWith({
                id: 4,
                body: { name: "Normal baru", percentage: 12, is_active: true },
            }),
        );
    });

    test("blocks submit and shows the shared message for an out-of-range percentage", async () => {
        renderDialog(<BufferFormDialog open onOpenChange={vi.fn()} />);

        fill("Lebaran", "1000");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Persentase maksimal 999,99")).toBeTruthy();
        expect(createMock).not.toHaveBeenCalled();
    });

    test("409 duplicate name maps to the name field and keeps the dialog open", async () => {
        createMock.mockRejectedValueOnce(
            new ApiClientError(409, "Nama buffer sudah dipakai", {
                details: [{ path: ["name"], message: "Nama buffer sudah dipakai" }],
            }),
        );
        const onOpenChange = vi.fn();
        renderDialog(<BufferFormDialog open onOpenChange={onOpenChange} />);

        fill("Normal", "10");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Nama buffer sudah dipakai")).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("other 409 (activation race, cap) goes to a toast, not a field", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(409, "Buffer aktif berubah, muat ulang"));
        const onOpenChange = vi.fn();
        const { store } = renderDialog(<BufferFormDialog open onOpenChange={onOpenChange} />);

        fill("Lebaran", "25");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(store.get(errorAtom)).toEqual({ message: "Buffer aktif berubah, muat ulang" }),
        );
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("409 message containing nama but no details goes to a toast, not the name field", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(409, "Nama buffer bentrok dengan aktivasi"));
        const { store } = renderDialog(<BufferFormDialog open onOpenChange={vi.fn()} />);

        fill("Lebaran", "25");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(store.get(errorAtom)).toEqual({ message: "Nama buffer bentrok dengan aktivasi" }),
        );
        expect(screen.queryByText("Nama buffer bentrok dengan aktivasi")).toBeNull();
    });

    test("422 details map onto the percentage field", async () => {
        createMock.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", {
                details: [{ path: ["percentage"], message: "Persentase minimal 0,01" }],
            }),
        );
        renderDialog(<BufferFormDialog open onOpenChange={vi.fn()} />);

        fill("Lebaran", "5");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Persentase minimal 0,01")).toBeTruthy();
    });
});
