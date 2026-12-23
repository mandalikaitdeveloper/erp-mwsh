// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { useForm, type UseFormReturn } from "react-hook-form";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { Form } from "@/components/ui/form/main";
import { ResponsePurchaseTrackingItemSchema, ResponsePurchaseTrackingShipmentSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { shipmentFormDefaults, type ShipmentFormValues } from "@/features/purchase/tracking/tracking-form.schema";
import { shipment, trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

const removeDocument = vi.fn<(input: { attachmentSlug: string; note: string }) => Promise<unknown>>();
let deleteReady = true;
let deletePending = false;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useActionTrackingDocumentDelete: () => ({ ready: deleteReady, isPending: deletePending, remove: removeDocument }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, ...rest }: { children: ReactNode; to?: string; params?: Record<string, string> } & Record<string, unknown>) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)} aria-label={rest["aria-label"] as string | undefined}>{children}</a>
    ),
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("./select.stub"));

import { TrackingShipmentDocuments } from "@/features/purchase/tracking/components/tracking-shipment-documents";

const KEYS = [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate, PERMISSIONS.purchase.importReceive];
const WAREHOUSES = {
    options: [{ value: "gudang-rm-a", label: "Gudang RM A" }],
    finishGoodsOptions: [{ value: "gudang-fg-a", label: "Gudang FG A" }],
    isLoading: false,
    emptyMessage: null,
    isError: false,
    retry: vi.fn(),
};
const storedDocument = (overrides: Record<string, unknown> = {}) => ({
    slug: "att-1",
    file_name: "sj-0123.pdf",
    document_type: "DELIVERY_NOTE",
    size: 2048,
    url: "https://files.test/sj-0123.pdf",
    ...overrides,
});
const parse = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const INCOMING = { slug: "qci-1", code: "QCI-0001", status: "AWAITING_RECEIPT" };
const item = ResponsePurchaseTrackingItemSchema.parse(trackingItem());

type Saved = ReturnType<typeof parse> | null;
let latest: UseFormReturn<ShipmentFormValues>;

function Harness({ saved, locked = false, disabled = false }: { saved: Saved; locked?: boolean; disabled?: boolean }) {
    // The form body passes the mark of the snapshot that seeded the form (final-decision BR67).
    const form = useForm<ShipmentFormValues>({ defaultValues: shipmentFormDefaults(saved, [item]) });
    latest = form;
    return (
        <Form methods={form} onSubmit={(event) => event.preventDefault()}>
            <TrackingShipmentDocuments form={form} category="IMPORT" saved={saved} warehouses={WAREHOUSES} locked={locked} disabled={disabled} sjNumberInternal={saved?.delivery_note_number_internal === true} />
        </Form>
    );
}
const view = (saved: Saved = null, permissions: string[] = KEYS, options: { locked?: boolean; disabled?: boolean } = {}) =>
    render(<Harness saved={saved} {...options} />, { store: signInWith(permissions) });

const fileOf = (name: string, type = "application/pdf"): File => new File(["x"], name, { type });
const fileInput = (): HTMLInputElement => globalThis.document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
const choose = (...files: File[]) => fireEvent.change(fileInput(), { target: { files } });
const setKind = (fileName: string, kind: "Surat Jalan" | "Packing List") => {
    fireEvent.keyDown(screen.getByRole("combobox", { name: `Jenis ${fileName}` }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: kind }));
};

beforeEach(() => {
    removeDocument.mockReset();
    removeDocument.mockResolvedValue({});
    deleteReady = true;
    deletePending = false;
});

describe("documents group access (AC5)", () => {
    test.each([
        ["the QC create key", [...WRITER_PERMISSIONS, PERMISSIONS.purchase.importReceive]],
        ["the category receive key", [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]],
        ["both keys", WRITER_PERMISSIONS],
    ])("without %s the group shows the message and no upload control", (_name, permissions) => {
        view(null, permissions);
        expect(screen.getByText("Anda tidak memiliki akses untuk mengirim dokumen ke QC.")).toBeTruthy();
        expect(globalThis.document.querySelector('input[type="file"]')).toBeNull();
        expect(screen.queryByRole("button", { name: /Pilih file/ })).toBeNull();
        expect(screen.queryByLabelText("Nomor SJ")).toBeNull();
        expect(screen.queryByLabelText("Gudang tujuan")).toBeNull();
    });

    test("with the tracking write key, the QC create key, and the category receive key the group offers every control", () => {
        view();
        expect(screen.getByRole("button", { name: /Pilih file/ })).toBeTruthy();
        expect(screen.getByLabelText("Nomor SJ")).toBeTruthy();
        expect(screen.getByLabelText("Tanggal SJ")).toBeTruthy();
        // S4-2a: the destination is the main RM Warehouse as read-only text. A FG warehouse is an item destination, never the shipment destination.
        expect(screen.queryByRole("combobox", { name: /Gudang tujuan/ })).toBeNull();
        expect(screen.getByTestId("shipment-destination").textContent).toBe("Gudang RM A");
    });
});

describe("Packing List as the main document, Surat Jalan optional", () => {
    test("the area is titled Packing List and says that a Surat Jalan is optional for the warehouse", () => {
        view();
        expect(screen.getAllByText("Packing List (min. 1 dokumen untuk dikirim ke QC)").length).toBeGreaterThan(0);
        expect(screen.getByText("Surat Jalan opsional. Gudang dapat mengunggah SJ saat Terima Fisik.")).toBeTruthy();
    });

    test("the kind menu lists Packing List before Surat Jalan", async () => {
        view();
        choose(fileOf("pl.pdf"));
        await screen.findByText("pl.pdf");
        fireEvent.keyDown(screen.getByRole("combobox", { name: "Jenis pl.pdf" }), { key: "ArrowDown" });
        const names = screen.getAllByRole("option").map((option) => option.textContent);
        expect(names.indexOf("Packing List")).toBeGreaterThanOrEqual(0);
        expect(names.indexOf("Packing List")).toBeLessThan(names.indexOf("Surat Jalan"));
    });

    test("the SJ number and date stay optional: a file of any kind is enough", () => {
        view();
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").required).toBe(false);
    });
});

describe("new files (BR1)", () => {
    test("shows the hint before the first document", () => {
        view();
        expect(screen.getByText("Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.")).toBeTruthy();
    });

    test("a chosen file is listed with its size and is a Packing List by default; Jenis moves it to Surat Jalan", async () => {
        view();
        choose(fileOf("packing-list.pdf"));
        expect(await screen.findByText("packing-list.pdf")).toBeTruthy();
        expect(latest.getValues("documents").map((entry) => [entry.selection.file.name, entry.kind])).toEqual([["packing-list.pdf", "PACKING_LIST"]]);
        setKind("packing-list.pdf", "Surat Jalan");
        await waitFor(() => expect(latest.getValues("documents")[0]?.kind).toBe("DELIVERY_NOTE"));
    });

    test("removes a chosen file with its control", async () => {
        view();
        choose(fileOf("a.pdf"), fileOf("b.pdf"));
        await screen.findByText("b.pdf");
        fireEvent.click(screen.getByRole("button", { name: "Hapus file a.pdf" }));
        await waitFor(() => expect(latest.getValues("documents").map((entry) => entry.selection.file.name)).toEqual(["b.pdf"]));
    });

    test("refuses another file type in the area before any request", async () => {
        view();
        choose(fileOf("notes.txt", "text/plain"));
        expect(await screen.findByText("Tipe file harus PDF, JPG, PNG, atau WebP")).toBeTruthy();
        expect(latest.getValues("documents")).toEqual([]);
    });

    test("shows a form error on the area and keeps the chosen files", async () => {
        view();
        choose(fileOf("a.pdf"));
        await screen.findByText("a.pdf");
        latest.setError("documents", { type: "server", message: "Total ukuran file maksimal 100 MB per simpan." });
        expect(await screen.findByText("Total ukuran file maksimal 100 MB per simpan.")).toBeTruthy();
        expect(screen.getByText("a.pdf")).toBeTruthy();
    });

    test("locks the area while the save runs", () => {
        view(null, KEYS, { disabled: true });
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").disabled).toBe(true);
    });
});

describe("saved SJ data and the incoming hint (AC19)", () => {
    test("AC19: a saved shipment shows SJ-01 and the SJ date 2026-12-12", () => {
        view(parse({ delivery_note_number: "SJ-01", delivery_note_date: "2026-12-12T00:00:00.000Z", qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").value).toBe("SJ-01");
        expect(screen.getByLabelText<HTMLInputElement>("Tanggal SJ").value).toBe("2026-12-12");
    });

    test("after the incoming exists the hint names it with its status and links to it", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }), [...KEYS, PERMISSIONS.qc.incomingRead]);
        expect(screen.queryByText("Simpan dengan minimal 1 dokumen (Packing List) untuk mengirim pengiriman ini ke QC.")).toBeNull();
        const link = screen.getByRole("link", { name: "Buka dokumen QC QCI-0001" });
        expect(link.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ slug: "qci-1" }));
        expect(screen.getByText(/Dalam Perjalanan/)).toBeTruthy();
    });

    test("without the QC incoming read key the hint shows the code and no link", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.queryByRole("link", { name: /Buka dokumen QC/ })).toBeNull();
        expect(screen.getByText(/Dokumen QC QCI-0001/)).toBeTruthy();
    });
});

describe("stored documents and their delete (BR7, AC11)", () => {
    const two = [storedDocument(), storedDocument({ slug: "att-2", file_name: "packing-list.pdf", document_type: "PACKING_LIST", url: "https://files.test/pl.pdf" })];

    test("lists every stored document with its type and a preview link", () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        const stored = screen.getByRole("list", { name: "Dokumen tersimpan" });
        expect(within(stored).getByText("sj-0123.pdf · Surat Jalan")).toBeTruthy();
        expect(within(stored).getByText("packing-list.pdf · Packing List")).toBeTruthy();
        expect(within(stored).getByRole("link", { name: "Lihat sj-0123.pdf" }).getAttribute("href")).toBe("https://files.test/sj-0123.pdf");
    });

    test("an unsafe preview address gets no link", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument({ url: "javascript:alert(1)" }), storedDocument({ slug: "att-2", file_name: "b.pdf" })] }));
        expect(screen.queryByRole("link", { name: "Lihat sj-0123.pdf" })).toBeNull();
        expect(screen.getByRole("link", { name: "Lihat b.pdf" })).toBeTruthy();
    });

    test("AC11: the last SJ or Packing List file has no delete control and the area says why", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()] }));
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).toBeTruthy();
    });

    test("with two files each one offers a delete control", () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        expect(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Hapus dokumen packing-list.pdf" })).toBeTruthy();
    });

    test("hides the delete control without the QC create key, after Terima Fisik, and while the incoming version is unknown", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const first = view(saved, WRITER_PERMISSIONS);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        first.unmount();
        const second = view(saved, KEYS, { locked: true });
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("sj-0123.pdf · Surat Jalan")).toBeTruthy();
        second.unmount();
        deleteReady = false;
        view(saved);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });

    test("B-F1: the delete control is gone while the sheet saves or waits for an uncertain save", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const idle = view(saved);
        expect(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" })).toBeTruthy();
        idle.unmount();
        view(saved, KEYS, { disabled: true });
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
        expect(screen.getByText("sj-0123.pdf · Surat Jalan")).toBeTruthy();
    });

    test("F2: the delete needs the QC create key and the category read key, not the category receive key", () => {
        const saved = parse({ qc_incoming: INCOMING, documents: two });
        const withoutReceive = view(saved, [...WRITER_PERMISSIONS, PERMISSIONS.qc.incomingCreate]);
        expect(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" })).toBeTruthy();
        withoutReceive.unmount();
        view(saved, [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, PERMISSIONS.purchase.localRead, PERMISSIONS.qc.incomingCreate]);
        expect(screen.queryByRole("button", { name: /Hapus dokumen/ })).toBeNull();
    });

    test("a delete needs a Catatan, then sends it with the document and closes", async () => {
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Hapus dokumen sj-0123.pdf?")).toBeTruthy();
        const confirm = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Hapus" });
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "File salah" } });
        expect(confirm.disabled).toBe(false);
        fireEvent.click(confirm);
        await waitFor(() => expect(removeDocument).toHaveBeenCalledWith({ attachmentSlug: "att-1", note: "File salah" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("AC11: a refused delete shows the message that one file must stay, and the dialog stays open", async () => {
        removeDocument.mockRejectedValueOnce(new ApiClientError(409, "Dokumen terakhir", { success: false, code: "QC_ARRIVAL_DOCUMENT_REQUIRED" }));
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "File salah" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        expect(await within(dialog).findByText("Minimal satu file Surat Jalan atau Packing List harus tetap ada")).toBeTruthy();
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    test("another refusal shows the server message in the dialog", async () => {
        removeDocument.mockRejectedValueOnce(new ApiClientError(409, "Versi dokumen berubah. Muat ulang.", { success: false, code: "STALE_VERSION" }));
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen packing-list.pdf" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Catatan"), { target: { value: "x" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
        expect(await within(dialog).findByText("Versi dokumen berubah. Muat ulang.")).toBeTruthy();
    });

    test("shows the busy label of ConfirmDialog while the delete runs", async () => {
        deletePending = true;
        view(parse({ qc_incoming: INCOMING, documents: two }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus dokumen sj-0123.pdf" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("button", { name: "Memproses..." })).toBeTruthy();
    });
});

describe("locked state after Terima Fisik (BR6)", () => {
    test("the documents, the SJ data, and the destination are read-only", () => {
        view(parse({ qc_incoming: INCOMING, documents: [storedDocument()], delivery_note_number: "SJ-01" }), KEYS, { locked: true });
        expect(screen.getByRole<HTMLButtonElement>("button", { name: /Pilih file/ }).disabled).toBe(true);
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").disabled).toBe(true);
        expect(screen.getByText("sj-0123.pdf · Surat Jalan")).toBeTruthy();
    });
});

// The mark of an internal SJ number below the locked field (final-decision BR67, AC95).
describe("an internal SJ number after Terima Fisik (AC95)", () => {
    const received = (fields: Record<string, unknown>) => parse({ qc_incoming: { ...INCOMING, status: "QUANTITY_CHECK" }, documents: [storedDocument()], ...fields });
    const sjBox = () => within(screen.getByLabelText<HTMLInputElement>("Nomor SJ").closest<HTMLElement>(".flex-col")!);

    test("AC95 SJ-2612-IMP-005 stands in the locked field with the text Nomor internal below it", () => {
        view(received({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true }), KEYS, { locked: true });
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").value).toBe("SJ-2612-IMP-005");
        expect(sjBox().getByText("Nomor internal")).toBeTruthy();
    });

    test("AC95 SJ-01 and a replaced number show no mark", () => {
        const first = view(received({ delivery_note_number: "SJ-01", delivery_note_number_internal: false }), KEYS, { locked: true });
        expect(screen.queryByText("Nomor internal")).toBeNull();
        first.unmount();
        view(received({ delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false }), KEYS, { locked: true });
        expect(screen.getByLabelText<HTMLInputElement>("Nomor SJ").value).toBe("SJ/XII/778");
        expect(screen.queryByText("Nomor internal")).toBeNull();
    });
});
