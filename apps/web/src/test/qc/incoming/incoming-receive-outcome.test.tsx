/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { ApiClientError } from "@/lib/api";
import { actAsOwnUserAtom, actAsTokenAtom } from "@/features/auth/auth.store";
import { notificationAtom } from "@/shared/store";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import * as service from "@/features/qc/incoming/incoming.service";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { signInWith, testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming, wireItemFields } from "../qc.fixtures";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));

// Page-level harness: the real detail page, the real receive hook, and the real dialog. Only the service is mocked.
const grants = ["qc:incoming:read", "qc:incoming:receive", qcCategoryRead("LOCAL"), poPermission("LOCAL", "receive")];
const uncertainTitle = "Status penyimpanan belum pasti";
const savedStale = "Terima fisik tersimpan. Data terbaru gagal dimuat.";

const storedPackingList: ResponseQCAttachmentDTO = {
  slug: "sj-1",
  owner_type: "INCOMING",
  document_type: "PACKING_LIST",
  title: "Packing List 001",
  original_name: "pl-001.pdf",
  mime_type: "application/pdf",
  size_bytes: 2048,
  uploaded_by: "qc@example.com",
  created_at: new Date("2026-10-16T10:00:00.000Z"),
  deleted_at: null,
};

const awaitingReceipt = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  status: "AWAITING_RECEIPT",
  delivery_note_number: "SJ-001",
  delivery_note_date: "2026-10-16",
  received_on: null,
  receipt: null,
  items: [{
    slug: "item-1",
    po_item_slug: "po-item-1",
    ...wireItemFields({ sku: "RM", name: "Bahan", unit: "KG" }),
    item_unit_qty: 100,
    delivery_note_qty: 100,
    allocated_qty: 100,
    received_qty: 0,
    accepted_qty: 0,
    difference_qty: 0,
    lots: [],
  }],
  timeline: [],
  attachments: [storedPackingList],
});

const received = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...awaitingReceipt(),
  status: "QUANTITY_CHECK",
  received_on: "2026-12-10",
});

const stops: Array<() => void> = [];

function page(detail: ResponseQCIncomingDTO = awaitingReceipt()) {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const store = signInWith(grants);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const read = vi.spyOn(service, "detail").mockResolvedValue(detail);
  const write = vi.spyOn(service, "receive").mockResolvedValue(received());
  stops.push(watchIncomingScope(client, store), () => client.clear());
  render(
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <IncomingDetailPage slug="inc-1" />
      </QueryClientProvider>
    </Provider>,
  );
  return { store, read, write };
}

const dialog = () => within(screen.getByRole("dialog"));
const submit = () => fireEvent.click(dialog().getByRole("button", { name: "Terima ke Gudang QC" }));
const resendButton = () => dialog().getByRole("button", { name: "Kirim Ulang" });
const openReceive = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Terima Fisik" }));
  fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan" }), { target: { value: "10" } });
  fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan" }), { target: { value: "10" } });
  // final-decision BR24: the Surat Jalan is required.
  fireEvent.change(sjNumberInput(), { target: { value: "SJ-01" } });
  fireEvent.change(dialog().getByLabelText(/Tanggal SJ/), { target: { value: "2026-12-08" } });
  chooseFile("SJ-01.pdf");
};
const sjNumberInput = () => dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement;
// `:disabled` also sees a disabled ancestor fieldset, which is how the locked form is read-only.
const isReadOnly = () => sjNumberInput().matches(":disabled");
const chooseFile = (name: string) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="File Tambah file Surat Jalan"]');
  if (!input) throw new Error("file input not rendered");
  fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], name, { type: "application/pdf" })] } });
};

afterEach(() => {
  cleanup();
  stops.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const dsM07Body = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";

describe("FS12-1b: DS-M07 uncertain text and Periksa Data", () => {
  it("FS12-1b: an uncertain dialog shows the DS-M07 title, body, and Periksa Data", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new TypeError("Lost"));

    submit();

    expect(await dialog().findByText(uncertainTitle)).toBeDefined();
    expect(dialog().getByText(dsM07Body)).toBeDefined();
    expect(dialog().getByRole("button", { name: "Periksa Data" })).toBeDefined();
  });

  it("FS12-1b: Periksa Data reloads the incoming detail once", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new TypeError("Lost"));
    submit();
    await dialog().findByText(uncertainTitle);
    const before = p.read.mock.calls.length;

    fireEvent.click(dialog().getByRole("button", { name: "Periksa Data" }));

    await waitFor(() => expect(p.read).toHaveBeenCalledTimes(before + 1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(p.read).toHaveBeenCalledTimes(before + 1);
    expect(p.write).toHaveBeenCalledTimes(1);
  });

  it("CR-fe F1: Periksa Data that finds the receive landed closes the dialog with the success state", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new TypeError("Lost"));
    submit();
    await dialog().findByText(uncertainTitle);
    p.read.mockResolvedValue(received());

    fireEvent.click(dialog().getByRole("button", { name: "Periksa Data" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(p.store.get(notificationAtom)).toEqual({ title: "QC Incoming", message: `Incoming ${received().incoming_number} diterima.` });
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(screen.queryByText(uncertainTitle)).toBeNull();
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});

describe("FS12-1: receive outcome on the incoming detail page", () => {
  it("FS12-1: a confirmed rejection unlocks the receive form and keeps its values", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new ApiClientError(400, "Status berubah", { code: "QC_STATE_INVALID" }));

    submit();

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(isReadOnly()).toBe(false));
    expect(dialog().queryByText(uncertainTitle)).toBeNull();
    expect(sjNumberInput().value).toBe("SJ-01");
    expect((dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("FS12-1: a lost answer keeps the receive read-only, and Kirim Ulang resends the same key, body, and files", async () => {
    const p = page();
    await openReceive();
    chooseFile("sj-002.pdf");
    p.write.mockRejectedValueOnce(new TypeError("Lost"));

    submit();

    expect(await dialog().findByText(uncertainTitle)).toBeDefined();
    expect(isReadOnly()).toBe(true);
    expect(dialog().queryByRole("button", { name: "Terima ke Gudang QC" })).toBeNull();

    fireEvent.click(resendButton());

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    const [first, second] = p.write.mock.calls;
    expect(second?.[0]).toBe(first?.[0]);
    expect(second?.[1].idempotency_key).toBe(first?.[1].idempotency_key);
    expect(second?.[1]).toEqual(first?.[1]);
    expect(second?.[1].sj_files?.[0]?.file).toBe(first?.[1].sj_files?.[0]?.file);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["429", new ApiClientError(429, "Terlalu banyak permintaan")],
    ["generic 422", new ApiClientError(422, "Data tidak valid")],
  ])("FS12-1: a rejected resend (429, generic 422) keeps the receive uncertain (%s)", async (_label, rejection) => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new TypeError("Lost"));
    submit();
    await dialog().findByText(uncertainTitle);
    p.write.mockRejectedValueOnce(rejection);

    fireEvent.click(resendButton());

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(resendButton().hasAttribute("disabled")).toBe(false));
    expect(dialog().getByText(uncertainTitle)).toBeDefined();
    expect(isReadOnly()).toBe(true);
    expect(resendButton()).toBeDefined();
  });

  it("FS12-1: an identity change before a resend sends no request", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(new TypeError("Lost"));
    submit();
    await dialog().findByText(uncertainTitle);

    p.store.set(actAsOwnUserAtom, testUser(grants, { id: "owner" }));
    p.store.set(actAsTokenAtom, "acting");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(p.write).toHaveBeenCalledTimes(1);
  });

  it("FS12-1: a failed refresh after a commit keeps the success", async () => {
    const p = page();
    await openReceive();
    p.write.mockResolvedValueOnce(received());
    p.read.mockRejectedValue(new TypeError("Offline"));

    submit();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText(savedStale)).toBeDefined();
    expect(screen.queryByText(uncertainTitle)).toBeNull();
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});

// AB28 (final-decision ui.md → Terima ke Gudang QC): another receive of the same PO changed its version. The refusal is sure; the
// dialog reads the Incoming again, keeps the entries and files, and sends the fresh PO version next.
describe("AB28: a sure 409 STALE_VERSION keeps the receive dialog through its detail read", () => {
  const READ_FAILED = "Data terbaru gagal dimuat. Coba lagi.";
  const stale = () => new ApiClientError(409, "Data sudah berubah. Muat ulang halaman.", { code: "STALE_VERSION" });
  const unavailable = () => new ApiClientError(503, "Layanan tidak tersedia", { code: "SERVICE_UNAVAILABLE" });
  const fresh = () => ResponseQCIncomingSchema.parse({ ...awaitingReceipt(), version: 4, po: { ...awaitingReceipt().po, version: 6 } });
  const sendButton = () => dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement;

  it("AB28: a 503 read shows the notice with the send off; 'Muat Ulang' succeeds; the entries and files stay; the next send carries the fresh PO version", async () => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(stale());
    p.read.mockRejectedValueOnce(unavailable());

    submit();

    expect(await dialog().findByText(READ_FAILED)).toBeDefined();
    expect(sendButton().disabled).toBe(true);
    expect(p.write).toHaveBeenCalledTimes(1);
    p.read.mockResolvedValue(fresh());

    fireEvent.click(dialog().getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(dialog().queryByText(READ_FAILED)).toBeNull());
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    expect(sjNumberInput().value).toBe("SJ-01");
    expect((dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan" }) as HTMLInputElement).value).toBe("10");
    submit();

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    const [first, second] = p.write.mock.calls;
    expect(first?.[1].expected_po_version).toBe(5);
    expect(second?.[1]).toMatchObject({ expected_version: 4, expected_po_version: 6, delivery_note_number: "SJ-01" });
    expect(second?.[1].sj_files?.[0]?.file).toBe(first?.[1].sj_files?.[0]?.file);
    expect(second?.[1].items).toEqual(first?.[1].items);
  });

  it("AB28: the send stays off while the read runs, and a successful read keeps the dialog open", async () => {
    const p = page();
    await openReceive();
    let answer!: (incoming: ResponseQCIncomingDTO) => void;
    p.write.mockRejectedValueOnce(stale());
    p.read.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));

    submit();

    await waitFor(() => expect(p.read.mock.calls.length).toBeGreaterThan(1));
    expect(sendButton().disabled).toBe(true);
    answer(fresh());
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(dialog().queryByText(READ_FAILED)).toBeNull();
  });

  // CODE review branch r1 F1 (D12, AB28): Purchasing corrected the Surat Jalan and so changed the Incoming version.
  const correctedSj = () => ResponseQCIncomingSchema.parse({ ...fresh(), delivery_note_number: "SJ-002", delivery_note_date: "2026-10-18" });
  const SJ_CHANGED = "Data Surat Jalan berubah di server. Periksa sebelum mengirim.";
  const openWithStoredSj = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Terima Fisik" }));
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan" }), { target: { value: "10" } });
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan" }), { target: { value: "10" } });
    chooseFile("SJ-001.pdf");
  };
  const dateInput = () => dialog().getByLabelText(/Tanggal SJ/) as HTMLInputElement;

  it("CR branch r1 F1: untouched SJ fields take the corrected stored values after the read; the files stay; the next send carries them", async () => {
    const p = page();
    await openWithStoredSj();
    expect(sjNumberInput().value).toBe("SJ-001");
    p.write.mockRejectedValueOnce(stale());
    p.read.mockResolvedValue(correctedSj());

    submit();

    await waitFor(() => expect(sjNumberInput().value).toBe("SJ-002"));
    expect(dateInput().value).toBe("2026-10-18");
    expect(dialog().queryByText(SJ_CHANGED)).toBeNull();
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    submit();

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    const [first, second] = p.write.mock.calls;
    expect(first?.[1]).toMatchObject({ delivery_note_number: "SJ-001", delivery_note_date: "2026-10-16" });
    expect(second?.[1]).toMatchObject({ expected_version: 4, expected_po_version: 6, delivery_note_number: "SJ-002", delivery_note_date: "2026-10-18" });
    expect(second?.[1].sj_files?.[0]?.file).toBe(first?.[1].sj_files?.[0]?.file);
  });

  it("CR branch r1 F1: an edited SJ number whose stored value also changed stays, shows the message, and the send waits for 'Pakai data server'", async () => {
    const p = page();
    await openWithStoredSj();
    fireEvent.change(sjNumberInput(), { target: { value: "SJ-01" } });
    p.write.mockRejectedValueOnce(stale());
    p.read.mockResolvedValue(correctedSj());

    submit();

    expect(await dialog().findByText(SJ_CHANGED)).toBeDefined();
    expect(sjNumberInput().value).toBe("SJ-01");
    await waitFor(() => expect(dateInput().value).toBe("2026-10-18"));
    expect(sendButton().disabled).toBe(true);

    // CODE review branch r2 F2: a focus is no resolution; the warehouse takes the server value.
    fireEvent.focus(sjNumberInput());
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(dialog().getByRole("button", { name: "Pakai data server untuk nomor SJ" }));

    await waitFor(() => expect(sendButton().disabled).toBe(false));
    submit();
    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    expect(p.write.mock.calls[1]?.[1]).toMatchObject({ expected_version: 4, delivery_note_number: "SJ-002", delivery_note_date: "2026-10-18" });
  });

  it.each([403, 404])("AB28: a %s read after STALE_VERSION closes the dialog", async (status) => {
    const p = page();
    await openReceive();
    p.write.mockRejectedValueOnce(stale());
    p.read.mockRejectedValue(new ApiClientError(status, "Incoming tidak dapat diakses"));

    submit();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(p.write).toHaveBeenCalledTimes(1);
  });
});

// final-decision BR63–BR66 (change 2026-12-22): an uncertain save keeps the mark "Tidak ada nomor SJ" (ui.md → Terima ke Gudang QC).
describe("Tidak ada nomor SJ through an uncertain save", () => {
  const withoutSj = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...awaitingReceipt(), delivery_note_number: null, delivery_note_date: null,
    attachments: [storedPackingList, { ...storedPackingList, slug: "att-sj", document_type: "DELIVERY_NOTE" }],
  });
  const sjMark = () => dialog().getByRole("checkbox", { name: "Tidak ada nomor SJ" });

  it("a lost answer keeps the checked mark read-only, and Kirim Ulang sends the same key and body with delivery_note_number_absent", async () => {
    vi.spyOn(service, "internalBatchSuggestion").mockResolvedValue({ number: "SJ-2612-IMP-005", stored: false });
    const p = page(withoutSj());
    fireEvent.click(await screen.findByRole("button", { name: "Terima Fisik" }));
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan" }), { target: { value: "10" } });
    fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan" }), { target: { value: "10" } });
    fireEvent.click(sjMark());
    await waitFor(() => expect((dialog().getByRole("textbox", { name: /^Nomor internal/ }) as HTMLInputElement).value).toBe("SJ-2612-IMP-005"));
    p.write.mockRejectedValueOnce(new TypeError("Lost"));

    submit();

    expect(await dialog().findByText(uncertainTitle)).toBeDefined();
    expect(sjMark().getAttribute("data-state")).toBe("checked");
    expect(sjMark().matches(":disabled")).toBe(true);
    fireEvent.click(resendButton());

    await waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    const [first, second] = p.write.mock.calls;
    expect(second?.[1]).toEqual(first?.[1]);
    expect(first?.[1]).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: "SJ-2612-IMP-005" });
    expect(first?.[1]).not.toHaveProperty("delivery_note_number");
  });
});
