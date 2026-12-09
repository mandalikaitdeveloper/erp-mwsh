/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { ApiClientError } from "@/lib/api";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

const previewState = vi.hoisted((): {
    mutate: ReturnType<typeof vi.fn>;
    isPending: boolean;
    isError: boolean;
    error?: unknown;
    data?: unknown;
} => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
    error: undefined,
    data: undefined,
}));
const confirmState = vi.hoisted((): {
    mutate: ReturnType<typeof vi.fn>;
    isPending: boolean;
    isError: boolean;
    isSuccess: boolean;
    error?: unknown;
    data?: unknown;
} => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
    error: undefined,
    data: undefined,
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useActionSettingsBootstrap: () => ({
        preview: previewState,
        confirm: confirmState,
    }),
}));

import { BootstrapPreviewDialog } from "@/features/forecast/settings/components/bootstrap-preview-dialog";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const store = createStore();
function wrapper({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

const previewPayload = {
    groups: [
        {
            name: "Parfum EDP",
            members: [
                {
                    item_id: "11111111-1111-4111-8111-111111111111",
                    sku: "FG001",
                    name: "Parfum A EDP 100ml",
                    role: null,
                                        reference_distribution_percentage: null,
                    distribution_percentage: 50,
                    safety_percentage: 20,
                },
            ],
        },
    ],
    diagnostics: [],
};

const twoMemberPreviewPayload = {
    groups: [
        {
            name: "Two Member Group",
            members: [
                {
                    ...previewPayload.groups[0]!.members[0]!,
                    role: "VIAL" as const,
                },
                {
                    ...previewPayload.groups[0]!.members[0]!,
                    item_id: "22222222-2222-4222-8222-222222222222",
                    sku: "FG002",
                    name: "Parfum Source",
                    role: "MAIN_BOTTLE" as const,
                },
            ],
        },
    ],
    diagnostics: [],
};

describe("BootstrapPreviewDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:settings",
            "forecast:edar-manage",
        ]);
        previewState.mutate.mockReset();
        previewState.isPending = false;
        previewState.isError = false;
        previewState.error = undefined;
        previewState.data = undefined;
        confirmState.mutate.mockReset();
        confirmState.isPending = false;
        confirmState.isError = false;
        confirmState.isSuccess = false;
        confirmState.error = undefined;
        confirmState.data = undefined;
    });

    test("renders dialog when open", () => {
        render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        expect(screen.getByText(/Saran Grup FG/i)).toBeTruthy();
    });

    test("has preview button", () => {
        render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        expect(screen.getByRole("button", { name: /lihat saran/i })).toBeTruthy();
    });

    test("preview button calls preview mutation", () => {
        render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /lihat saran/i }));
        expect(previewState.mutate).toHaveBeenCalled();
    });

    test("renders editable candidates after preview resolves", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        expect(screen.getByDisplayValue("Parfum EDP")).toBeTruthy();
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A EDP 100ml")).toBeTruthy();
        expect(screen.queryByText("parfum-a")).toBeNull();
    });

    test("confirm submits the reviewed candidates with optional reason", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);

        const nameInput = screen.getByDisplayValue("Parfum EDP");
        fireEvent.change(nameInput, { target: { value: "Parfum EDP A" } });
        fireEvent.click(screen.getByRole("button", { name: /konfirmasi/i }));

        expect(confirmState.mutate).toHaveBeenCalledWith({
            groups: [
                {
                    name: "Parfum EDP A",
                    members: [
                        {
                            item_id: "11111111-1111-4111-8111-111111111111",
                            role: null,
                                                        reference_distribution_percentage: null,
                            distribution_percentage: 50,
                            safety_percentage: 20,
                        },
                    ],
                },
            ],
            reason: undefined,
        });
    });

    test.each(["EDAR", "SAFETY"])("keeps blank bootstrap %s invalid and blocks confirm", (field) => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        const input = screen.getByLabelText(new RegExp(`${field} Parfum A EDP 100ml`, "i")) as HTMLInputElement;
        fireEvent.change(input, { target: { value: "" } });
        expect(input.value).toBe("");
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: /konfirmasi/i }));
        expect(confirmState.mutate).not.toHaveBeenCalled();
    });

    // Review F1 (2026-12-08): ACUAN above the shared bound blocks confirm like EDAR and SAFETY.
    test("keeps bootstrap ACUAN above 999.99 invalid and blocks confirm", () => {
        permissionState.permissions.add("forecast:acuan-manage");
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        const input = screen.getByLabelText(/ACUAN Parfum A EDP 100ml/i) as HTMLInputElement;
        fireEvent.change(input, { target: { value: "1000" } });
        expect(input.value).toBe("1000");
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: /konfirmasi/i }));
        expect(confirmState.mutate).not.toHaveBeenCalled();
    });

    test("keeps confirm blocked when another percentage field becomes valid", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        fireEvent.change(screen.getByLabelText(/EDAR Parfum A EDP 100ml/i), { target: { value: "" } });
        fireEvent.change(screen.getByLabelText(/SAFETY Parfum A EDP 100ml/i), { target: { value: "25" } });
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("clears invalid state when preview is replaced", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        fireEvent.change(screen.getAllByLabelText(/SAFETY Parfum A EDP 100ml/i)[0]!, { target: { value: "" } });
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: /preview ulang/i }));
        previewState.data = twoMemberPreviewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("prunes invalid state when the invalid member is removed", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = twoMemberPreviewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        fireEvent.change(screen.getAllByLabelText(/SAFETY Parfum A EDP 100ml/i)[0]!, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: /hapus parfum a edp 100ml/i }));
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("prunes invalid state when the invalid group is removed", () => {
        const twoGroups = {
            ...twoMemberPreviewPayload,
            groups: [...twoMemberPreviewPayload.groups, { ...previewPayload.groups[0]!, name: "Second Group" }],
        };
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = twoGroups;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        fireEvent.change(screen.getAllByLabelText(/SAFETY Parfum A EDP 100ml/i)[0]!, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: /hapus grup two member group/i }));
        expect((screen.getByRole("button", { name: /konfirmasi/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("labels role and reason controls", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = twoMemberPreviewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);
        expect(screen.getByRole("combobox", { name: /role parfum a edp 100ml/i })).toBeTruthy();
        expect(screen.getByRole("textbox", { name: /alasan/i })).toBeTruthy();
    });

    test("shows stale message on 409 confirm error", () => {
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);

        confirmState.isError = true;
        confirmState.error = new ApiClientError(409, "Data berubah");
        rerender(<BootstrapPreviewDialog open onOpenChange={() => {}} />);

        expect(screen.getByText(/data berubah sejak preview/i)).toBeTruthy();
    });

    test("closes dialog on confirm success", () => {
        const onOpenChange = vi.fn();
        const { rerender } = render(<BootstrapPreviewDialog open onOpenChange={onOpenChange} />, { wrapper });
        previewState.data = previewPayload;
        rerender(<BootstrapPreviewDialog open onOpenChange={onOpenChange} />);

        confirmState.isSuccess = true;
        rerender(<BootstrapPreviewDialog open onOpenChange={onOpenChange} />);

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("does not render when closed", () => {
        const { container } = render(<BootstrapPreviewDialog open={false} onOpenChange={() => {}} />, { wrapper });
        expect(container.innerHTML).toBe("");
    });

    test("does not render without forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        const { container } = render(<BootstrapPreviewDialog open onOpenChange={() => {}} />, { wrapper });
        expect(container.innerHTML).toBe("");
    });
});
