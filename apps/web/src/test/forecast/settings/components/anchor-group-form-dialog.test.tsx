/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { ApiClientError } from "@/lib/api";

const createMutateMock = vi.fn();
const updateMutateMock = vi.fn();
let activeRequests = 0;

vi.mock("@/features/forecast/settings/use.anchor-group", () => ({
    useFormAnchorGroup: () => ({
        create: {
            mutateAsync: vi.fn(async (...args: unknown[]) => {
                activeRequests += 1;
                try {
                    return await createMutateMock(...args);
                } finally {
                    activeRequests -= 1;
                }
            }),
            get isPending() {
                return activeRequests > 0;
            },
        },
        update: {
            mutateAsync: vi.fn(async (...args: unknown[]) => {
                activeRequests += 1;
                try {
                    return await updateMutateMock(...args);
                } finally {
                    activeRequests -= 1;
                }
            }),
            get isPending() {
                return activeRequests > 0;
            },
        },
    }),
}));

interface MockRmPickerProps {
    value?: string;
    onChange?: (value: string) => void;
    placeholder?: string;
    "aria-label"?: string;
    excludeSlugs?: string[];
    selectedLabel?: string;
    queryOptions?: (params: {
        search?: string;
        take: number;
        page: number;
        sortBy: "name";
        sortOrder: "asc";
        is_others?: boolean;
    }) => { queryKey: readonly unknown[]; queryFn?: () => unknown };
}

const capturedPickerProps: MockRmPickerProps[] = [];

vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: (props: MockRmPickerProps) => {
        capturedPickerProps.push(props);
        const {
            value,
            onChange,
            placeholder,
            "aria-label": ariaLabel,
        } = props;
        return (
            <input
                data-testid="rm-picker"
                aria-label={ariaLabel || placeholder || "Pilih RM"}
                value={value}
                onChange={(e) => onChange?.(e.target.value)}
            />
        );
    },
}));

import { AnchorGroupFormDialog } from "@/features/forecast/settings/components/anchor-group-form-dialog";

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        </JotaiProvider>
    );
    return render(ui, { wrapper: Wrapper });
}

describe("AnchorGroupFormDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        activeRequests = 0;
        capturedPickerProps.length = 0;
    });

    test("renders dialog fields when open", () => {
        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );
        expect(screen.getByText("Tambah Grup Anchor")).toBeTruthy();
        expect(screen.getByLabelText(/Nama grup/i)).toBeTruthy();
        expect(screen.getByLabelText(/Satuan anchor/i)).toBeTruthy();
        expect(screen.getByLabelText(/Isi per pack/i)).toBeTruthy();
        expect(screen.getByLabelText(/Jumlah pack/i)).toBeTruthy();
        expect(screen.getByLabelText(/Berat/i)).toBeTruthy();
        expect(screen.getByLabelText(/Minimum beli/i)).toBeTruthy();
        expect(screen.queryByLabelText(/Stok per unit anchor/i)).toBeNull();
    });

    test("shows the read-only conversion line computed from the inputs", () => {
        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );
        fireEvent.change(screen.getByLabelText(/Jumlah pack/i), { target: { value: "140" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });
        expect(screen.getByText("1 lembar = 0,357142857 satuan stok RM · 1 pack = 35,714285714 satuan stok RM")).toBeTruthy();
    });

    test("submits form data when valid", async () => {
        createMutateMock.mockResolvedValueOnce({ id: 1 });
        const onOpenChange = vi.fn();

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={onOpenChange} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Baru" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Jumlah pack/i), { target: { value: "140" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });
        fireEvent.change(screen.getByLabelText(/Minimum beli/i), { target: { value: "20" } });

        // Anchor RM picker
        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        // Add member
        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(createMutateMock).toHaveBeenCalledWith({
                name: "Grup Baru",
                anchor_rm_slug: "rm-anchor",
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                reference_packs: 140,
                reference_stock_quantity: 5000,
                minimum_order_packs: 20,
                safety_percentage: 25,
                members: [{ rm_slug: "rm-member", yield_per_anchor_unit: 2.5 }],
            });
        });
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("maps 409 conflict error with details to the member row 1 RM field (B1)", async () => {
        const error = new ApiClientError(
            409,
            "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain",
            {
                success: false,
                error: "ConflictError",
                message: "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain",
                code: "CONFLICT",
                details: [
                    { path: ["members", 1, "rm_slug"], message: "RM sudah terdaftar di grup anchor lain" },
                ],
            },
        );
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Konflik Member 1" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        // Add member row 0
        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        let updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member-0" } });
        let yieldInputs = screen.getAllByLabelText(/Yield/i);
        fireEvent.change(yieldInputs[0], { target: { value: "2.5" } });

        // Add member row 1
        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[2], { target: { value: "rm-member-1" } });
        yieldInputs = screen.getAllByLabelText(/Yield/i);
        fireEvent.change(yieldInputs[1], { target: { value: "3.0" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            const currentPickers = screen.getAllByTestId("rm-picker");
            const anchorField = currentPickers[0].parentElement!;
            const member0Field = currentPickers[1].parentElement!;
            const member1Field = currentPickers[2].parentElement!;

            // Member row 1 RM field shows the conflict error
            expect(within(member1Field).getByText("RM sudah terdaftar di grup anchor lain")).toBeTruthy();

            // Anchor and member row 0 RM fields do not show the error
            expect(within(member0Field).queryByText("RM sudah terdaftar di grup anchor lain")).toBeNull();
            expect(within(anchorField).queryByText("RM sudah terdaftar di grup anchor lain")).toBeNull();
            expect(screen.queryByRole("alert")).toBeNull();
        });
    });

    test("maps 409 conflict error with details to the anchor RM field (B1)", async () => {
        const error = new ApiClientError(
            409,
            "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain",
            {
                success: false,
                error: "ConflictError",
                message: "Salah satu RM sudah menjadi anchor atau anggota di grup anchor lain",
                code: "CONFLICT",
                details: [
                    { path: ["anchor_rm_slug"], message: "RM sudah terdaftar di grup anchor lain" },
                ],
            },
        );
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Konflik Anchor" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        // Add member row 0
        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member-0" } });
        const yieldInputs = screen.getAllByLabelText(/Yield/i);
        fireEvent.change(yieldInputs[0], { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            const currentPickers = screen.getAllByTestId("rm-picker");
            const anchorField = currentPickers[0].parentElement!;
            const member0Field = currentPickers[1].parentElement!;

            // Anchor RM field shows the conflict error
            expect(within(anchorField).getByText("RM sudah terdaftar di grup anchor lain")).toBeTruthy();

            // Member row 0 RM field does not show the error
            expect(within(member0Field).queryByText("RM sudah terdaftar di grup anchor lain")).toBeNull();
            expect(screen.queryByRole("alert")).toBeNull();
        });
    });

    test("maps 422 validation error details to fields", async () => {
        const error = new ApiClientError(422, "Validation Error", {
            details: [
                { path: ["name"], message: "Nama grup sudah digunakan" },
            ],
        });
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Duplikat" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Nama grup sudah digunakan")).toBeTruthy();
        });
    });

    test("displays 500 error as root error above buttons (C3)", async () => {
        const error = new ApiClientError(500, "Internal Server Error terjadi pada server");
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Error 500" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Internal Server Error terjadi pada server")).toBeTruthy();
        });
    });

    test("displays root-level issue without path as root error (C3)", async () => {
        const error = new ApiClientError(422, "Validation Error", {
            details: [
                { path: [], message: "Aturan grup anchor tidak terpenuhi pada sistem" },
            ],
        });
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Root Issue" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Aturan grup anchor tidak terpenuhi pada sistem")).toBeTruthy();
        });
    });

    test("falls back to root error when 409 response has malformed details (C3)", async () => {
        const error = new ApiClientError(409, "Konflik versi data grup anchor", {
            details: [
                { path: 7, message: "Konflik" },
            ],
        });
        createMutateMock.mockRejectedValueOnce(error);

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Malformed" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByText("Konflik versi data grup anchor")).toBeTruthy();
        });
    });

    test("submits with a pending promise, blocks close on Escape and X button, and closes only for original session (C13)", async () => {
        let resolveCreate!: (value: unknown) => void;
        const pendingPromise = new Promise((resolve) => {
            resolveCreate = resolve;
        });
        createMutateMock.mockReturnValueOnce(pendingPromise);

        const onOpenChange = vi.fn();
        const { rerender } = renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={onOpenChange} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Pending" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        // Buttons must become disabled while request is pending
        await waitFor(() => {
            expect(screen.getByRole("button", { name: "Menyimpan…" })).toBeTruthy();
        });
        expect(screen.getByRole("button", { name: "Batal" }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("button", { name: "Menyimpan…" }).hasAttribute("disabled")).toBe(true);

        // Press Escape and click X close button while pending
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // Dialog must remain open
        expect(onOpenChange).not.toHaveBeenCalled();

        // Advance session by closing and reopening the dialog
        rerender(<AnchorGroupFormDialog open={false} onOpenChange={onOpenChange} />);
        rerender(<AnchorGroupFormDialog open={true} onOpenChange={onOpenChange} />);

        // Resolve the stale promise from the first session
        resolveCreate({ id: 1 });
        await new Promise((r) => setTimeout(r, 50));

        // onOpenChange(false) must NOT be called for the new session
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("submits with a pending promise and closes dialog when original session resolves (C13)", async () => {
        let resolveCreate!: (value: unknown) => void;
        const pendingPromise = new Promise((resolve) => {
            resolveCreate = resolve;
        });
        createMutateMock.mockReturnValueOnce(pendingPromise);

        const onOpenChange = vi.fn();
        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={onOpenChange} />,
        );

        fireEvent.change(screen.getByLabelText(/Nama grup/i), { target: { value: "Grup Pending Selesai" } });
        fireEvent.change(screen.getByLabelText(/Satuan anchor/i), { target: { value: "lembar" } });
        fireEvent.change(screen.getByLabelText(/Isi per pack/i), { target: { value: "100" } });
        fireEvent.change(screen.getByLabelText(/Berat/i), { target: { value: "5000" } });

        const pickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(pickers[0], { target: { value: "rm-anchor" } });

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));
        const updatedPickers = screen.getAllByTestId("rm-picker");
        fireEvent.change(updatedPickers[1], { target: { value: "rm-member" } });
        fireEvent.change(screen.getByLabelText(/Yield/i), { target: { value: "2.5" } });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => {
            expect(screen.getByRole("button", { name: "Menyimpan…" })).toBeTruthy();
        });

        // Press Escape and click X close button while pending
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        // Dialog must remain open
        expect(onOpenChange).not.toHaveBeenCalled();

        // Resolve promise on the original session
        resolveCreate({ id: 1 });

        await waitFor(() => {
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
    });

    test("passes forecast lookup queryOptions to both anchor and member RmPicker instances (C5)", () => {
        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} />,
        );

        fireEvent.click(screen.getByRole("button", { name: /Tambah member/i }));

        expect(capturedPickerProps.length).toBeGreaterThanOrEqual(2);
        const anchorPicker = capturedPickerProps[0];
        const memberPicker = capturedPickerProps[capturedPickerProps.length - 1];

        expect(typeof anchorPicker.queryOptions).toBe("function");
        expect(typeof memberPicker.queryOptions).toBe("function");

        const sampleParams = {
            search: "absorb",
            take: 50,
            page: 1,
            sortBy: "name" as const,
            sortOrder: "asc" as const,
        };

        const anchorOpts = anchorPicker.queryOptions!(sampleParams);
        expect(anchorOpts.queryKey[0]).toBe("forecast.rm.anchor-groups.materials");
        expect(anchorOpts.queryKey[0]).not.toContain("/inventory/rm");
        expect(anchorOpts.queryKey[0]).not.toContain("inventory.rm");

        const memberOpts = memberPicker.queryOptions!(sampleParams);
        expect(memberOpts.queryKey[0]).toBe("forecast.rm.anchor-groups.materials");
        expect(memberOpts.queryKey[0]).not.toContain("/inventory/rm");
        expect(memberOpts.queryKey[0]).not.toContain("inventory.rm");
    });

    test("populates safety_percentage from initialData in edit mode", () => {
        const initialData = {
            id: 10,
            name: "Grup Edit",
            anchor_unit_label: "lembar",
            units_per_pack: 50,
            stock_per_anchor_unit: 2000,
            reference_packs: 10,
            reference_stock_quantity: 100000,
            minimum_order_packs: 20,
            safety_percentage: 15,
            is_valid: true,
            invalid_reasons: [],
            items: [
                { rm_slug: "rm-anchor", rm_barcode: null, rm_name: "Anchor RM", role: "ANCHOR" as const, yield_per_anchor_unit: null },
            ],
            updated_by: null,
            updated_at: new Date(),
        };

        renderWithProviders(
            <AnchorGroupFormDialog open={true} onOpenChange={vi.fn()} initialData={initialData} />,
        );

        const safetyInput = screen.getByLabelText(/% Safety/i) as HTMLInputElement;
        expect(safetyInput.value).toBe("15");
        expect((screen.getByLabelText(/Jumlah pack/i) as HTMLInputElement).value).toBe("10");
        expect((screen.getByLabelText(/Berat/i) as HTMLInputElement).value).toBe("100000");
        expect((screen.getByLabelText(/Minimum beli/i) as HTMLInputElement).value).toBe("20");
    });
});
