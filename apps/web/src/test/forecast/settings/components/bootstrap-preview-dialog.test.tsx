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
            is_others: false,
            members: [
                {
                    fg_slug: "parfum-a",
                    fg_code: "FG001",
                    fg_name: "Parfum A EDP 100ml",
                    role: null,
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: null,
                    distribution_percentage: 50,
                    safety_percentage: 20,
                },
            ],
        },
    ],
    diagnostics: [],
};

describe("BootstrapPreviewDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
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
                    is_others: false,
                    members: [
                        {
                            fg_slug: "parfum-a",
                            role: null,
                            mirror_source_fg_slug: null,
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
