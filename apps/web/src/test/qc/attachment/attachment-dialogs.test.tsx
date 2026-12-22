/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/features/qc/attachment/attachment.service", () => ({
    upload: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
}));

import { ApiClientError } from "@/lib/api";
import { formatWib } from "@/lib/utils";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { AttachmentDeleteDialog } from "@/features/qc/attachment/components/attachment-delete-dialog";
import { AttachmentList } from "@/features/qc/attachment/components/attachment-list";
import { AttachmentUploadDialog } from "@/features/qc/attachment/components/attachment-upload-dialog";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { navigateToAttachment } from "@/features/qc/attachment/components/attachment-download";
import { defaultQCAttachmentTitle } from "@/features/qc/attachment/qc-attachment-files";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { setupQueryClient } from "../qc.render";

// Radix and cmdk measure their popovers; jsdom has neither API.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

// A 400 issue on a path that the form does not render (expected_version) must stay visible.
const versionIssue = () =>
    new ApiClientError(400, "Validasi gagal", { details: [{ path: ["expected_version"], message: "Versi dokumen tidak valid" }] });

async function pickDocumentType(label: string) {
    fireEvent.click(screen.getByRole("combobox", { name: /tipe dokumen/i }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("AttachmentUploadDialog", () => {
    it("shows an API issue without a form field on the dialog", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(versionIssue());
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        await pickDocumentType("Surat Jalan");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        expect((await screen.findByRole("alert")).textContent).toContain("Versi dokumen tidak valid");
    });

    it("keeps a title issue on the title field", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(
            new ApiClientError(400, "Validasi gagal", { details: [{ path: ["title"], message: "Judul terlalu panjang" }] }),
        );
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        await pickDocumentType("Surat Jalan");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await screen.findByText("Judul terlalu panjang");
        // The title field shows the issue; the dialog shows no second copy of it.
        expect(screen.getAllByRole("alert").map((node) => node.textContent)).toEqual(["Judul terlalu panjang"]);
    });
});

describe("AttachmentUploadDialog slow upload", () => {
    // The upload stays pending until the test resolves it.
    const slowUpload = () => {
        let finish: (value: ResponseQCAttachmentDTO) => void = () => undefined;
        vi.mocked(attachmentService.upload).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        return (value: ResponseQCAttachmentDTO) => finish(value);
    };
    const startUpload = async () => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        await pickDocumentType("Surat Jalan");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
    };
    const props = { ownerType: "INCOMING", ownerSlug: "inc-1", ownerVersion: 4 } as const;

    it("does not close the dialog that the officer opened after cancelling the upload dialog", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        const view = render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        await startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
        // The page closes the upload dialog and opens another dialog (for example Cek Kuantitas).
        view.rerender(<AttachmentUploadDialog open={false} onOpenChange={onOpenChange} {...props} />);

        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
    });

    it("does not close a new upload session when the upload of an older session completes", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        const view = render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        await startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        view.rerender(<AttachmentUploadDialog open={false} onOpenChange={onOpenChange} {...props} />);
        view.rerender(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />);

        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("closes the dialog when the upload of the current session completes", async () => {
        const finish = slowUpload();
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={onOpenChange} {...props} />, { wrapper });

        await startUpload();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        await act(async () => finish({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO));
        expect(onOpenChange.mock.calls).toEqual([[false]]);
    });
});

describe("AttachmentUploadDialog idempotency key", () => {
    const pick = () => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf", lastModified: 1 })] } });
    };
    const unggah = () => fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
    const sent = () => vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => data);

    it("keeps the key on a retry of the same selection, makes a new key when the same file is chosen again, and sends no selection id", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValue(new TypeError("Failed to fetch"));
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pick();
        await pickDocumentType("Surat Jalan");
        unggah();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        await waitFor(() => expect((screen.getByRole("button", { name: "Unggah" }) as HTMLButtonElement).disabled).toBe(false));
        unggah();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(2));
        await waitFor(() => expect((screen.getByRole("button", { name: "Unggah" }) as HTMLButtonElement).disabled).toBe(false));
        // The officer removes nothing, but chooses the same file again: a new selection.
        pick();
        unggah();
        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(3));

        const [first, retry, again] = sent();
        expect(retry?.idempotency_key).toBe(first?.idempotency_key);
        expect(again?.idempotency_key).not.toBe(first?.idempotency_key);
        for (const data of sent()) expect(data).not.toHaveProperty("selection_id");
        vi.mocked(attachmentService.upload).mockReset();
    });
});

describe("AttachmentUploadDialog title", () => {
    const pick = (name: string, type: string) => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["x"], name, { type })] } });
    };
    const title = () => screen.getByRole("textbox") as HTMLInputElement;

    it("follows the chosen file until the officer types a title", () => {
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pick("SJ-01.pdf", "application/pdf");
        expect(title().value).toBe(defaultQCAttachmentTitle("SJ-01.pdf"));
        pick("Foto-Lot.png", "image/png");
        expect(title().value).toBe(defaultQCAttachmentTitle("Foto-Lot.png"));

        fireEvent.change(title(), { target: { value: "Surat jalan asli" } });
        pick("Foto-2.png", "image/png");
        expect(title().value).toBe("Surat jalan asli");
    });
});

describe("AttachmentUploadDialog Tipe dokumen", () => {
    const pickFile = () => {
        const input = document.querySelector<HTMLInputElement>('input[type="file"]');
        if (!input) throw new Error("file input not rendered");
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
    };

    it("owner INCOMING: offers Surat Jalan, Packing List, and Lainnya, with no default", async () => {
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        const select = screen.getByRole("combobox", { name: /tipe dokumen/i });
        expect(select.textContent).not.toMatch(/Surat Jalan|Packing List|Lainnya/);
        fireEvent.click(select);

        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent)).toEqual(["Surat Jalan", "Packing List", "Lainnya"]);
    });

    it.each(["ISSUE"] as const)("owner %s: shows no Tipe dokumen and sends no document_type", async (ownerType) => {
        vi.mocked(attachmentService.upload).mockResolvedValueOnce({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO);
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType={ownerType} ownerSlug="own-1" ownerVersion={2} />, { wrapper });
        expect(screen.queryByRole("combobox", { name: /tipe dokumen/i })).toBeNull();

        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        const [, , data] = vi.mocked(attachmentService.upload).mock.calls[0] ?? [];
        expect(data).not.toHaveProperty("document_type");
    });

    it("owner INCOMING: refuses to upload without a type, names the field, and sends nothing", async () => {
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pickFile();
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        expect(await screen.findByText("Tipe dokumen wajib dipilih")).toBeDefined();
        expect(attachmentService.upload).not.toHaveBeenCalled();
    });

    it("owner INCOMING: sends the chosen type with the file, the title, and the owner version", async () => {
        vi.mocked(attachmentService.upload).mockResolvedValueOnce({ slug: "att-9", title: "sj" } as ResponseQCAttachmentDTO);
        const onOpenChange = vi.fn();
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={onOpenChange} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pickFile();
        await pickDocumentType("Packing List");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await waitFor(() => expect(attachmentService.upload).toHaveBeenCalledTimes(1));
        expect(vi.mocked(attachmentService.upload).mock.calls[0]).toEqual([
            "INCOMING",
            "inc-1",
            { file: expect.any(File), title: "sj", document_type: "PACKING_LIST", expected_version: 4, idempotency_key: expect.any(String) },
        ]);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    it("keeps a document_type issue of the API on the Tipe dokumen field", async () => {
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(
            new ApiClientError(400, "Validasi gagal", { details: [{ path: ["document_type"], message: "Tipe dokumen tidak sesuai" }] }),
        );
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });

        pickFile();
        await pickDocumentType("Surat Jalan");
        fireEvent.click(screen.getByRole("button", { name: "Unggah" }));

        await screen.findByText("Tipe dokumen tidak sesuai");
        expect(screen.getAllByRole("alert").map((node) => node.textContent)).toEqual(["Tipe dokumen tidak sesuai"]);
    });
});

describe("AttachmentList", () => {
    const attachmentOf = (slug: string, title: string, document_type: ResponseQCAttachmentDTO["document_type"]): ResponseQCAttachmentDTO => ({
        slug,
        owner_type: "INCOMING",
        document_type,
        title,
        original_name: `${slug}.pdf`,
        mime_type: "application/pdf",
        size_bytes: 2048,
        uploaded_by: "purchase@example.com",
        created_at: new Date("2026-11-20T03:00:00.000Z"),
        deleted_at: null,
    });
    const sj = attachmentOf("att-sj", "Surat Jalan SJ-001", "SURAT_JALAN");
    const packing = attachmentOf("att-pl", "Packing List SJ-001", "PACKING_LIST");
    const other = attachmentOf("att-ot", "Foto kemasan", "OTHER");
    const renderList = (props: Partial<Parameters<typeof AttachmentList>[0]> = {}) => {
        const { wrapper } = setupQueryClient();
        return render(
            <AttachmentList
                attachments={[sj, packing, other]}
                ownerType="INCOMING"
                ownerSlug="inc-1"
                ownerVersion={3}
                incomingStatus="AWAITING_RECEIPT"
                canDelete
                {...props}
            />,
            { wrapper },
        );
    };
    const openActions = async (title: string) => {
        fireEvent.keyDown(screen.getByRole("button", { name: `Aksi lainnya ${title}` }), { key: "ArrowDown" });
        return screen.findByRole("menu");
    };

    it("owner INCOMING: renders exactly the columns of ui.md, with the data of each file", () => {
        renderList();

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "Tipe",
            "Judul",
            "File",
            "Diunggah oleh",
            "Tanggal",
            "Aksi",
        ]);
        const rows = screen.getAllByRole("row").slice(1);
        expect(rows.map((row) => within(row).getAllByRole("cell").slice(0, 5).map((cell) => cell.textContent))).toEqual(
            [sj, packing, other].map((attachment) => [
                { SURAT_JALAN: "Surat Jalan", PACKING_LIST: "Packing List", OTHER: "Lainnya", BERITA_ACARA: "Berita Acara" }[attachment.document_type],
                attachment.title,
                attachment.original_name,
                "purchase@example.com",
                formatWib(attachment.created_at),
            ]),
        );
        expect(screen.queryByRole("columnheader", { name: /Ukuran|Tipe File/ })).toBeNull();
    });

    it.each(["ISSUE"] as const)("owner %s: shows no Tipe column, the other columns stay", (ownerType) => {
        renderList({ ownerType, incomingStatus: undefined, attachments: [{ ...other, owner_type: ownerType }] });

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Judul", "File", "Diunggah oleh", "Tanggal", "Aksi"]);
    });

    it("without canDownload: Unduh is hidden on every row, Hapus stays", () => {
        renderList({ canDownload: false });

        expect(screen.queryAllByRole("button", { name: /^Lihat / })).toHaveLength(0);
        expect(screen.queryAllByRole("button", { name: /^Unduh / })).toHaveLength(0);
        expect(screen.getAllByRole("button", { name: /^Aksi lainnya / }).length).toBeGreaterThan(0);
    });

    it("without canDownload: the menu keeps Hapus and omits Unduh", async () => {
        renderList({ canDownload: false, attachments: [packing] });
        const menu = await openActions(packing.title);
        expect(within(menu).queryByRole("menuitem", { name: /Unduh/ })).toBeNull();
        expect(within(menu).getByRole("menuitem", { name: /Hapus/ })).toBeDefined();
    });

    it("opens Pratinjau Lampiran when Lihat is clicked", async () => {
        vi.mocked(attachmentService.download).mockResolvedValueOnce({ url: "https://files.example.com/preview", expires_at: new Date() });
        renderList({ canDelete: false, attachments: [packing], incomingStatus: undefined });
        fireEvent.click(screen.getByRole("button", { name: `Lihat ${packing.title}` }));
        expect(await screen.findByRole("dialog", { name: "Pratinjau Lampiran" })).toBeDefined();
    });

    it("downloads from the direct row action and reports a 403", async () => {
        vi.mocked(attachmentService.download).mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
        const store = createStore();
        const { client } = setupQueryClient();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
        );
        render(<AttachmentList attachments={[packing]} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={3} canDelete={false} incomingStatus={undefined} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: `Unduh ${packing.title}` }));
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Akses ditolak"));
        expect(attachmentService.download).toHaveBeenCalledWith("INCOMING", "inc-1", packing.slug, "attachment");
    });

    it("downloads from the menu action with attachment disposition and reports a 403", async () => {
        vi.mocked(attachmentService.download).mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
        const store = createStore();
        const { client } = setupQueryClient();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
        );
        render(<AttachmentList attachments={[packing]} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={3} canDelete incomingStatus="AWAITING_RECEIPT" />, { wrapper });
        const menu = await openActions(packing.title);
        fireEvent.click(within(menu).getByRole("menuitem", { name: /Unduh/ }));
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Akses ditolak"));
        expect(attachmentService.download).toHaveBeenCalledWith("INCOMING", "inc-1", packing.slug, "attachment");
    });

    it("shows the menu Unduh action disabled while a download is pending", async () => {
        vi.mocked(attachmentService.download).mockReturnValueOnce(new Promise(() => undefined));
        renderList({ attachments: [packing] });
        const menu = await openActions(packing.title);
        fireEvent.click(within(menu).getByRole("menuitem", { name: /Unduh/ }));
        const reopened = await openActions(packing.title);
        expect(within(reopened).getByRole("menuitem", { name: /Unduh/ }).getAttribute("aria-disabled")).toBe("true");
    });

    it("without delete rights: shows Lihat and Unduh as direct row actions", () => {
        renderList({ canDelete: false, attachments: [packing], incomingStatus: undefined });
        expect(screen.getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Unduh Packing List SJ-001" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Aksi lainnya Packing List SJ-001" })).toBeNull();
    });

    it("keeps direct Unduh when deletable is true but delete permissions are missing", () => {
        renderList({ canDelete: true, deleteAllOf: [PERMISSIONS.qc.incomingCreate], attachments: [packing] });
        expect(screen.getByRole("button", { name: "Unduh Packing List SJ-001" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Aksi lainnya Packing List SJ-001" })).toBeNull();
    });

    it("with delete rights: groups Unduh and Hapus in Aksi lainnya after Lihat", async () => {
        renderList({ attachments: [packing] });
        const row = screen.getByRole("row", { name: /Packing List SJ-001/ });
        expect(within(row).getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        const actions = within(row).getByRole("button", { name: "Aksi lainnya Packing List SJ-001" });
        fireEvent.keyDown(actions, { key: "ArrowDown" });
        const menu = await screen.findByRole("menu");
        expect(within(menu).getByRole("menuitem", { name: /Unduh/ })).toBeDefined();
        expect(within(menu).getByRole("separator")).toBeDefined();
        expect(within(menu).getByRole("menuitem", { name: /Hapus/ })).toBeDefined();
    });

    it("before the receive: Hapus shows on a Packing List row and on a Lainnya row", async () => {
        renderList();

        for (const title of ["Packing List SJ-001", "Foto kemasan"]) {
            const menu = await openActions(title);
            expect(within(menu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBeNull();
            fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
        }
    });

    it.each(["QUANTITY_CHECK", "QUALITY_CHECK", "INSPECTION_COMPLETED", "CANCELLED"] as const)(
        "after the receive (%s): Hapus is hidden on every row, Unduh stays",
        (incomingStatus) => {
            renderList({ incomingStatus });

            expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
            expect(screen.getAllByRole("button", { name: /^Lihat / })).toHaveLength(3);
            expect(screen.getAllByRole("button", { name: /^Unduh / })).toHaveLength(3);
        },
    );

    it("fails closed: an INCOMING list without a status shows no Hapus", () => {
        renderList({ incomingStatus: undefined });

        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
    });

    it("without the write key: Hapus is hidden before the receive too", () => {
        renderList({ canDelete: false });

        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
    });

    it("AC13: disables Hapus on the only arrival file, a Surat Jalan row, and explains why", async () => {
        renderList({ attachments: [sj, other] });

        const menu = await openActions("Surat Jalan SJ-001");
        const button = within(menu).getByRole("menuitem", { name: /Hapus/ });
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect((await screen.findAllByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).length).toBeGreaterThan(0);
    });

    it("AC13: hides Hapus on the only Packing List file before the receive and keeps Hapus on the Lainnya file", async () => {
        renderList({ attachments: [packing, other] });

        const menu = await openActions("Packing List SJ-001");
        expect(within(menu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBe("true");
        expect((await screen.findAllByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).length).toBeGreaterThan(0);
        fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

        const otherMenu = await openActions("Foto kemasan");
        expect(within(otherMenu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBeNull();
    });

    it("AC14: enables Hapus on the Surat Jalan row and on the Packing List row when both files exist", async () => {
        renderList();

        for (const title of ["Surat Jalan SJ-001", "Packing List SJ-001"]) {
            const menu = await openActions(title);
            expect(within(menu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBeNull();
            fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
        }
    });

    it("does not open the delete dialog from the disabled row", async () => {
        renderList({ attachments: [sj, other] });

        const menu = await openActions("Surat Jalan SJ-001");
        fireEvent.click(within(menu).getByRole("menuitem", { name: /Hapus/ }));

        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("enables Hapus on a Surat Jalan row when a second Surat Jalan row exists", async () => {
        const second = attachmentOf("att-sj2", "Surat Jalan susulan", "SURAT_JALAN");
        renderList({ attachments: [sj, second, packing] });

        for (const title of ["Surat Jalan SJ-001", "Surat Jalan susulan"]) {
            const menu = await openActions(title);
            expect(within(menu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBeNull();
            fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
        }
    });

    it("ignores a deleted Surat Jalan row when it counts the active ones", async () => {
        const deleted = { ...attachmentOf("att-sj0", "Surat Jalan lama", "SURAT_JALAN"), deleted_at: new Date("2026-11-20T04:00:00.000Z") };
        renderList({ attachments: [deleted, sj] });

        const menu = await openActions("Surat Jalan SJ-001");
        expect(within(menu).getByRole("menuitem", { name: /Hapus/ }).getAttribute("aria-disabled")).toBe("true");
    });

    it("opens the delete dialog for an allowed row", async () => {
        renderList();

        const menu = await openActions("Foto kemasan");
        fireEvent.click(within(menu).getByRole("menuitem", { name: /Hapus/ }));

        expect(await screen.findByRole("alertdialog")).toBeDefined();
    });
});

describe("attachment download navigation", () => {
    it("uses a hidden iframe for the URL and removes it after the download starts", async () => {
        vi.useFakeTimers();
        navigateToAttachment("https://files.example.com/attachment");
        const iframe = document.querySelector<HTMLIFrameElement>("iframe");
        expect(iframe?.hidden).toBe(true);
        expect(iframe?.src).toBe("https://files.example.com/attachment");
        await vi.advanceTimersByTimeAsync(60_000);
        expect(document.querySelector("iframe")).toBeNull();
        vi.useRealTimers();
    });
});

describe("AttachmentDeleteDialog", () => {
    const attachment = { slug: "att-1", title: "Foto SJ" } as ResponseQCAttachmentDTO;

    it.each([
        ["QC_ATTACHMENT_LOCKED", 409, "Lampiran tidak dapat dihapus setelah kedatangan diterima"],
    ])("maps %s to the wording of ui.md on the dialog", async (code, status, text) => {
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(new ApiClientError(status, "server message", { code }));
        const { wrapper } = setupQueryClient();
        render(
            <AttachmentDeleteDialog open onOpenChange={vi.fn()} attachment={attachment} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={2} />,
            { wrapper },
        );

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah unggah" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        expect((await screen.findByRole("alert")).textContent).toBe(text);
    });

    it("AC13: shows the refusal that one Surat Jalan or Packing List file must stay", async () => {
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(new ApiClientError(400, "server message", { code: "QC_ARRIVAL_DOCUMENT_REQUIRED" }));
        const { wrapper } = setupQueryClient();
        render(
            <AttachmentDeleteDialog open onOpenChange={vi.fn()} attachment={attachment} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={2} />,
            { wrapper },
        );

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah unggah" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        expect((await screen.findByRole("alert")).textContent).toBe("Minimal satu file Surat Jalan atau Packing List harus tetap ada");
    });

    it("shows an API issue without a form field on the dialog", async () => {
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(versionIssue());
        const { wrapper } = setupQueryClient();
        render(
            <AttachmentDeleteDialog open onOpenChange={vi.fn()} attachment={attachment} ownerType="ISSUE" ownerSlug="iss-1" ownerVersion={2} />,
            { wrapper },
        );

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah unggah" } });
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(attachmentService.remove).toHaveBeenCalledTimes(1));
        expect((await screen.findByRole("alert")).textContent).toContain("Versi dokumen tidak valid");
    });
});

describe("Attachment dialogs focus after a refused save (DS-O04)", () => {
    const upload = () => { const button = screen.getByRole("button", { name: "Unggah" }); button.focus(); fireEvent.click(button); };

    it("upload: the empty Tipe dokumen, then the missing file, then a refused title", async () => {
        const { wrapper } = setupQueryClient();
        render(<AttachmentUploadDialog open onOpenChange={vi.fn()} ownerType="INCOMING" ownerSlug="inc-1" ownerVersion={4} />, { wrapper });
        upload();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: /tipe dokumen/i })));

        await pickDocumentType("Surat Jalan");
        fireEvent.change(screen.getByRole("textbox", { name: "Judul" }), { target: { value: "SJ" } });
        upload();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pilih file" })));

        vi.mocked(attachmentService.upload).mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { details: [{ path: ["title"], message: "Judul terlalu panjang" }] }));
        const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
        fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" })] } });
        upload();
        await screen.findByText("Judul terlalu panjang");
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Judul" })));
    });

    it("delete: the empty reason, then a refusal without a field", async () => {
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(versionIssue());
        const { wrapper } = setupQueryClient();
        const attachment = { slug: "att-1", title: "Foto SJ" } as ResponseQCAttachmentDTO;
        render(<AttachmentDeleteDialog open onOpenChange={vi.fn()} attachment={attachment} ownerType="ISSUE" ownerSlug="iss-1" ownerVersion={2} />, { wrapper });
        const remove = () => { const button = screen.getByRole("button", { name: "Hapus" }); button.focus(); fireEvent.click(button); };
        remove();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox")));

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "Salah unggah" } });
        remove();
        const message = await screen.findByText(/Versi dokumen tidak valid/);
        await waitFor(() => expect(document.activeElement).toBe(message.closest("[data-form-error]")));
    });
});
