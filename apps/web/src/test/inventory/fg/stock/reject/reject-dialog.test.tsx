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

describe("FGRejectDialog attachment picker keyboard access (UIT U30)", () => {
    const target = { fgSlug: "fg-1", locationType: "WAREHOUSE" as const, locationSlug: "wh-1", goodQty: 10 };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function isTabbable(el: HTMLElement) {
        return el instanceof HTMLButtonElement && !el.disabled && el.tabIndex >= 0 && el.closest("[hidden]") === null;
    }

    it("renders the picker as a focusable button that opens the hidden file input", () => {
        const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
        renderWithProviders(<FGRejectDialog open={true} onOpenChange={vi.fn()} target={target} />);

        const picker = screen.getByRole("button", { name: /pilih file dokumen/i });
        expect(isTabbable(picker)).toBe(true);
        expect(picker.getAttribute("type")).toBe("button");
        picker.focus();
        expect(document.activeElement).toBe(picker);

        const fileInput = document.getElementById("reject-file-input");
        expect(fileInput).toBeInstanceOf(HTMLInputElement);
        expect(fileInput!.getAttribute("type")).toBe("file");
        expect(fileInput!.getAttribute("accept")).toContain("application/pdf");

        // Enter and Space activate a native <button> as a click event.
        fireEvent.click(picker);
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(clickSpy.mock.contexts[0]).toBe(fileInput);
    });

    it("keeps the remove button reachable and restores the picker after removal", () => {
        renderWithProviders(<FGRejectDialog open={true} onOpenChange={vi.fn()} target={target} />);
        const fileInput = document.getElementById("reject-file-input") as HTMLInputElement;
        const file = new File(["%PDF-1.4"], "bukti.pdf", { type: "application/pdf" });

        fireEvent.change(fileInput, { target: { files: [file] } });
        const remove = screen.getByRole("button", { name: /hapus lampiran/i });
        expect(isTabbable(remove)).toBe(true);

        fireEvent.click(remove);
        expect(screen.queryByText("bukti.pdf")).toBeNull();
        expect(isTabbable(screen.getByRole("button", { name: /pilih file dokumen/i }))).toBe(true);
    });

    it("keeps size validation and the inline error", () => {
        renderWithProviders(<FGRejectDialog open={true} onOpenChange={vi.fn()} target={target} />);
        const fileInput = document.getElementById("reject-file-input") as HTMLInputElement;
        const big = new File(["x"], "besar.pdf", { type: "application/pdf" });
        Object.defineProperty(big, "size", { value: 51 * 1024 * 1024 });

        fireEvent.change(fileInput, { target: { files: [big] } });
        expect(screen.getByText(/melebihi batas maksimum 50 MB/i)).toBeTruthy();
        expect(screen.getByRole("button", { name: /pilih file dokumen/i })).toBeTruthy();
    });
});
