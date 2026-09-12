// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/features/rbac/position/use.position", () => ({ useFormPosition: vi.fn() }));

import { PositionFormDialog } from "@/features/rbac/position/components/position-form";
import { useFormPosition } from "@/features/rbac/position/use.position";

const DIVISION_ID = "00000000-0000-4000-8000-000000000001";
const POSITION_ID = "00000000-0000-4000-8000-000000000002";
const createMutateAsync = vi.fn();
const updateMutateAsync = vi.fn();

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

function renderDialog(defaultValues?: Parameters<typeof PositionFormDialog>[0]["defaultValues"]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["rbac.division", "list", { take: 100 }], {
        items: [{ id: DIVISION_ID, name: "Operasional", slug: "operasional", created_at: new Date(), updated_at: new Date(), deleted_at: null }],
        total: 1,
        page: 1,
        take: 100,
    });
    return render(
        <QueryClientProvider client={queryClient}>
            <PositionFormDialog
                open
                onOpenChange={() => {}}
                title={defaultValues ? "Edit Posisi" : "Tambah Posisi"}
                defaultValues={defaultValues}
            />
        </QueryClientProvider>,
    );
}

describe("PositionFormDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        createMutateAsync.mockResolvedValue({});
        updateMutateAsync.mockResolvedValue({});
        vi.mocked(useFormPosition).mockReturnValue({
            create: { mutateAsync: createMutateAsync, isPending: false },
            update: { mutateAsync: updateMutateAsync, isPending: false },
        } as never);
    });

    test("submits create without slug or is_system", async () => {
        renderDialog();

        fireEvent.click(screen.getByRole("combobox", { name: /DIVISI/ }));
        fireEvent.click(await screen.findByText("Operasional"));
        fireEvent.change(screen.getByLabelText(/NAMA POSISI/), { target: { value: "Staff" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(createMutateAsync).toHaveBeenCalledWith({
            division_id: DIVISION_ID,
            name: "Staff",
            permissions: [],
        }));
        expect(createMutateAsync.mock.calls[0]?.[0]).not.toHaveProperty("slug");
        expect(createMutateAsync.mock.calls[0]?.[0]).not.toHaveProperty("is_system");
    });

    test("submits edit using only editable profile fields", async () => {
        renderDialog({
            id: POSITION_ID,
            division_id: DIVISION_ID,
            name: "Staff",
            slug: "staff",
            is_system: false,
            permissions: [],
            division: { id: DIVISION_ID, name: "Operasional", slug: "operasional" },
            created_at: new Date("2026-01-01"),
            updated_at: new Date("2026-01-01"),
            deleted_at: null,
        });

        fireEvent.change(screen.getByLabelText(/NAMA POSISI/), { target: { value: "Supervisor" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledWith({
            id: POSITION_ID,
            body: { division_id: DIVISION_ID, name: "Supervisor" },
        }));
        expect(updateMutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("slug");
        expect(updateMutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("is_system");
        expect(screen.queryByLabelText("SLUG")).toBeNull();
        expect(screen.queryByText(/Posisi sistem/i)).toBeNull();
    });
});
