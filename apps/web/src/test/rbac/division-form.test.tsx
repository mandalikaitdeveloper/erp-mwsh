// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/features/rbac/division/use.division", () => ({
    useDivisions: vi.fn(),
    useFormDivision: vi.fn(),
    useActionDivision: vi.fn(),
}));

import { DivisionFormDialog } from "@/features/rbac/division/components";
import { useFormDivision } from "@/features/rbac/division/use.division";

const createMutateAsync = vi.fn();
const updateMutateAsync = vi.fn();

function renderDialog(defaultValues?: Parameters<typeof DivisionFormDialog>[0]["defaultValues"]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <DivisionFormDialog
                open
                onOpenChange={() => {}}
                title={defaultValues ? "Edit Divisi" : "Tambah Divisi"}
                defaultValues={defaultValues}
            />
        </QueryClientProvider>,
    );
}

describe("DivisionFormDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        createMutateAsync.mockResolvedValue({});
        updateMutateAsync.mockResolvedValue({});
        vi.mocked(useFormDivision).mockReturnValue({
            create: { mutateAsync: createMutateAsync, isPending: false },
            update: { mutateAsync: updateMutateAsync, isPending: false },
        } as never);
    });

    test("submits create using only the public name field", async () => {
        renderDialog();

        fireEvent.change(screen.getByLabelText(/NAMA DIVISI/), { target: { value: "Operasional" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(createMutateAsync).toHaveBeenCalledWith({ name: "Operasional" }));
        expect(createMutateAsync.mock.calls[0]?.[0]).not.toHaveProperty("slug");
    });

    test("submits edit without a client-owned slug", async () => {
        renderDialog({
            id: "00000000-0000-4000-8000-000000000001",
            name: "Operasional",
            slug: "operasional",
            created_at: new Date("2026-01-01"),
            updated_at: new Date("2026-01-01"),
            deleted_at: null,
        });

        fireEvent.change(screen.getByLabelText(/NAMA DIVISI/), { target: { value: "Operasi" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledWith({
            id: "00000000-0000-4000-8000-000000000001",
            body: { name: "Operasi" },
        }));
        expect(updateMutateAsync.mock.calls[0]?.[0].body).not.toHaveProperty("slug");
        expect(screen.queryByLabelText("SLUG")).toBeNull();
    });
});
