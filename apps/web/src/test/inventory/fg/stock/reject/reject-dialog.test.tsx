/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FGRejectDialog } from "@/features/inventory/fg/stock/reject/components/reject-dialog";
import { RequestDocumentAttachmentSchema } from "@erp/shared/inventory/document-attachment/document-attachment.schema";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as any;
window.HTMLElement.prototype.scrollIntoView ??= () => {};

const mockUploadAttachmentAsync = vi.fn();
const mockCreateAsync = vi.fn();

vi.mock("@/features/inventory/fg/stock/reject/use.reject", () => ({
    useFormRejectFG: () => ({
        create: { mutateAsync: mockCreateAsync, isPending: false },
    }),
    useActionRejectFG: () => ({
        uploadAttachment: { mutateAsync: mockUploadAttachmentAsync, isPending: false },
    }),
    useRejectFGLocationOptions: () => ({
        options: [{ value: "wh-1", label: "Gudang Utama" }],
        isLoading: false,
    }),
}));

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    return render(
        <Provider store={store}>
            <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
        </Provider>,
    );
}

describe("FGRejectDialog (F7)", () => {
    it("renders form with noValidate to allow Zod validation to handle inputs", () => {
        renderWithProviders(
            <FGRejectDialog
                open={true}
                onOpenChange={vi.fn()}
                target={{
                    fgSlug: "fg-1",
                    fgName: "Parfum Melati",
                    locationType: "WAREHOUSE",
                    locationSlug: "wh-1",
                    goodQty: 10,
                }}
            />,
        );

        const qtyInput = screen.getByLabelText(/jumlah reject/i);
        expect(qtyInput).toBeTruthy();
        expect(qtyInput.closest("form")?.noValidate).toBe(true);
    });
});

describe("FGRejectDialog attachment upload payload (F17)", () => {
    it("sends a title of at most 120 characters and keeps the original file name", async () => {
        mockCreateAsync.mockResolvedValueOnce({ slug: "rej-1", version: 3 });
        mockUploadAttachmentAsync.mockResolvedValueOnce({});
        const longName = `${"a".repeat(196)}.pdf`;
        expect(longName).toHaveLength(200);
        const file = new File(["%PDF-1.4"], longName, { type: "application/pdf" });

        const { container } = renderWithProviders(
            <FGRejectDialog
                open={true}
                onOpenChange={vi.fn()}
                target={{
                    fgSlug: "fg-1",
                    fgName: "Parfum Melati",
                    locationType: "WAREHOUSE",
                    locationSlug: "wh-1",
                    goodQty: 10,
                }}
            />,
        );

        fireEvent.change(screen.getByLabelText(/alasan reject/i), { target: { value: "Botol retak" } });
        const fileInput = container.ownerDocument.getElementById("reject-file-input");
        expect(fileInput).toBeTruthy();
        fireEvent.change(fileInput!, { target: { files: [file] } });
        expect(screen.getByText(longName)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /simpan reject/i }));

        await waitFor(() => expect(mockUploadAttachmentAsync).toHaveBeenCalledTimes(1));
        const { slug, formData } = mockUploadAttachmentAsync.mock.calls[0]![0] as {
            slug: string;
            formData: FormData;
        };
        expect(slug).toBe("rej-1");

        const title = formData.get("title");
        expect(typeof title).toBe("string");
        expect((title as string).length).toBeLessThanOrEqual(120);

        const sentFile = formData.get("file");
        expect(sentFile).toBeInstanceOf(File);
        expect((sentFile as File).name).toBe(longName);

        expect(formData.get("expected_version")).toBe("3");
        expect(formData.get("idempotency_key")).toEqual(expect.any(String));

        const parsed = RequestDocumentAttachmentSchema.safeParse({
            title,
            expected_version: formData.get("expected_version"),
            idempotency_key: formData.get("idempotency_key"),
        });
        expect(parsed.success).toBe(true);
    });
});

describe("FGRejectDialog default occurred_on (contract §2)", () => {
    const originalTz = process.env.TZ;

    afterEach(() => {
        vi.useRealTimers();
        if (originalTz === undefined) delete process.env.TZ;
        else process.env.TZ = originalTz;
    });

    it("uses today in Asia/Jakarta, not the browser time zone", async () => {
        process.env.TZ = "UTC";
        vi.useFakeTimers({ toFake: ["Date"] });
        // 2026-10-16 18:30 UTC is 2026-10-17 01:30 in Asia/Jakarta.
        vi.setSystemTime(new Date("2026-10-16T18:30:00.000Z"));
        mockCreateAsync.mockResolvedValueOnce({ slug: "rej-2", version: 1 });

        renderWithProviders(
            <FGRejectDialog
                open={true}
                onOpenChange={vi.fn()}
                target={{ fgSlug: "fg-1", locationType: "WAREHOUSE", locationSlug: "wh-1", goodQty: 10 }}
            />,
        );

        fireEvent.change(screen.getByLabelText(/alasan reject/i), { target: { value: "Botol retak" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan reject/i }));

        await waitFor(() => expect(mockCreateAsync).toHaveBeenCalled());
        expect(mockCreateAsync.mock.lastCall?.[0]).toMatchObject({ occurred_on: "2026-10-17" });
    });
});
