/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { ApiClientError } from "@/lib/api";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";
import { wireIncoming, wireItemFields } from "@/test/qc/qc.fixtures";
import { signInWith } from "@/test/purchase/tracking/render-with-store";

vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

// CODE review branch r2 F1 and F2 (D12, AB28, FS12, DS-M06): Purchasing corrects the stored Surat Jalan while Terima Fisik is
// open. The send follows the stored data that the warehouse saw; an edit of the warehouse never overwrites a correction unseen.
const GRANTS = ["qc:incoming:receive", poPermission("LOCAL", "read"), poPermission("LOCAL", "receive")];
const SJ_CHANGED = "Data Surat Jalan berubah di server. Periksa sebelum mengirim.";
const UNCERTAIN = "Status penyimpanan belum pasti";

const attachmentOf = (slug: string, document_type: ResponseQCAttachmentDTO["document_type"]): ResponseQCAttachmentDTO => ({
  slug, owner_type: "INCOMING", document_type, title: slug, original_name: `${slug}.pdf`, mime_type: "application/pdf", size_bytes: 2048,
  uploaded_by: "purchase@example.com", created_at: new Date("2026-12-08T03:00:00.000Z"), deleted_at: null,
});

// SJ-A: the stored Surat Jalan when the dialog opens. Both documents are stored, so no file is needed.
const stored = (overrides: Record<string, unknown> = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  status: "AWAITING_RECEIPT",
  delivery_note_number: "SJ-A",
  delivery_note_date: "2026-12-08",
  received_on: null,
  receipt: null,
  items: [{ slug: "item-a", po_item_slug: "po-item-a", ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "KG" }),
    item_unit_qty: 0, delivery_note_qty: 100, allocated_qty: 100, received_qty: 0, accepted_qty: 0, difference_qty: 0, lots: [] }],
  timeline: [],
  attachments: [attachmentOf("sj-a", "DELIVERY_NOTE"), attachmentOf("pl-a", "PACKING_LIST")],
  ...overrides,
});
// SJ-B: Purchasing corrected the Surat Jalan, so the Incoming has a new version.
const corrected = () => stored({ version: 4, po: { ...wireIncoming.po, version: 6 }, delivery_note_number: "SJ-B", delivery_note_date: "2026-12-09" });
const received = () => stored({ status: "QUANTITY_CHECK", received_on: "2026-12-10" });
const stale = () => new ApiClientError(409, "Data sudah berubah. Muat ulang halaman.", { code: "STALE_VERSION" });

// The page keeps the attempt (FS12-1): the host holds the real slot and hook, with an `open` and a detail the test can change.
function Host({ incoming, open = true, reload }: { incoming: ResponseQCIncomingDTO; open?: boolean; reload: () => Promise<boolean> }) {
  const slot = useIncomingReceiveSlot();
  const receive = useIncomingReceive(incoming.slug, slot);
  return <IncomingReceiveDialog open={open} onOpenChange={vi.fn()} incoming={incoming} receive={receive} reload={reload} />;
}
const wrapper = () => {
  const store = signInWith(GRANTS);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
};

const dialog = () => within(screen.getByRole("dialog"));
const numberInput = () => dialog().getByLabelText(/Nomor SJ/) as HTMLInputElement;
const dateInput = () => dialog().getByLabelText(/Tanggal SJ/) as HTMLInputElement;
const sendButton = () => dialog().getByRole("button", { name: "Terima ke Gudang QC" }) as HTMLButtonElement;
const serverButton = (field: "nomor SJ" | "tanggal SJ") => dialog().getByRole("button", { name: `Pakai data server untuk ${field}` });
const enterBoxes = () => {
  fireEvent.change(dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" }), { target: { value: "10" } });
  fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "10" } });
};

let receiveMock: MockInstance<typeof service.receive>;
beforeEach(() => {
  receiveMock = vi.spyOn(service, "receive");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CR branch r2 F1: a held attempt keeps the stored Surat Jalan that it followed (D12, AB28, FS12)", () => {
  // The reviewer's sequence: a lost reply, Purchasing stores SJ-B, the detail refreshes, the dialog opens again on the held
  // attempt, and Kirim Ulang gets STALE_VERSION. The read brings SJ-B again.
  const loseAndReopen = async (edit?: string) => {
    const reload = vi.fn(async () => true);
    const view = render(<Host incoming={stored()} reload={reload} />, { wrapper: wrapper() });
    enterBoxes();
    if (edit !== undefined) fireEvent.change(numberInput(), { target: { value: edit } });
    receiveMock.mockRejectedValueOnce(new TypeError("Lost"));
    fireEvent.click(sendButton());
    expect(await dialog().findByText(UNCERTAIN)).toBeDefined();
    view.rerender(<Host incoming={corrected()} reload={reload} open={false} />);
    view.rerender(<Host incoming={corrected()} reload={reload} />);
    expect(numberInput().value).toBe(edit ?? "SJ-A");
    expect(dateInput().value).toBe("2026-12-08");
    receiveMock.mockRejectedValueOnce(stale());
    fireEvent.click(dialog().getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  };

  it("untouched SJ fields take SJ-B at the release, and the next send carries SJ-B with the fresh versions", async () => {
    await loseAndReopen();

    await waitFor(() => expect(numberInput().value).toBe("SJ-B"));
    expect(dateInput().value).toBe("2026-12-09");
    expect(dialog().queryByText(SJ_CHANGED)).toBeNull();
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    receiveMock.mockResolvedValueOnce(received());
    fireEvent.click(sendButton());

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(3));
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ delivery_note_number: "SJ-A", delivery_note_date: "2026-12-08" });
    expect(receiveMock.mock.calls[2]?.[1]).toMatchObject({ expected_version: 4, expected_po_version: 6, delivery_note_number: "SJ-B", delivery_note_date: "2026-12-09" });
  });

  it("an explicit edit stays with the conflict; 'Pakai data server' takes SJ-B; a new edit after it is sent", async () => {
    await loseAndReopen("SJ-A-REV");

    expect(await dialog().findByText(SJ_CHANGED)).toBeDefined();
    expect(numberInput().value).toBe("SJ-A-REV");
    expect(dialog().getByText("Data server: SJ-B")).toBeDefined();
    await waitFor(() => expect(dateInput().value).toBe("2026-12-09"));
    expect(sendButton().disabled).toBe(true);

    fireEvent.click(serverButton("nomor SJ"));

    expect(numberInput().value).toBe("SJ-B");
    expect(dialog().queryByText(SJ_CHANGED)).toBeNull();
    expect(dialog().queryByText("Data server: SJ-B")).toBeNull();
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    fireEvent.change(numberInput(), { target: { value: "SJ-C" } });
    expect(dialog().queryByText(SJ_CHANGED)).toBeNull();
    receiveMock.mockResolvedValueOnce(received());
    fireEvent.click(sendButton());

    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(3));
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ delivery_note_number: "SJ-A-REV" });
    expect(receiveMock.mock.calls[2]?.[1]).toMatchObject({ expected_version: 4, delivery_note_number: "SJ-C", delivery_note_date: "2026-12-09" });
  });
});

describe("CR branch r2 F2: a Surat Jalan conflict shows the server value and has its own resolution (DS-M06)", () => {
  // A sure 409 whose read waits: the fields stay editable, so the warehouse can focus and edit before the read answers.
  const staleWithDelayedRead = () => {
    let answer!: (fresh: boolean) => void;
    const reload = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    const view = render(<Host incoming={stored()} reload={reload} />, { wrapper: wrapper() });
    enterBoxes();
    receiveMock.mockRejectedValueOnce(stale());
    fireEvent.click(sendButton());
    return {
      reload,
      // The read answers with SJ-B, as the page does: the detail changes, then the read resolves.
      answer: () => {
        view.rerender(<Host incoming={corrected()} reload={reload} />);
        answer(true);
      },
    };
  };

  it("a field focused and edited before a delayed read keeps the conflict through focus; typing the server value clears it and its error", async () => {
    const read = staleWithDelayedRead();
    await waitFor(() => expect(read.reload).toHaveBeenCalledTimes(1));
    fireEvent.focus(numberInput());
    fireEvent.change(numberInput(), { target: { value: "SJ-A-REV" } });

    read.answer();

    expect(await dialog().findByText(SJ_CHANGED)).toBeDefined();
    expect(dialog().getByText("Data server: SJ-B")).toBeDefined();
    await waitFor(() => expect(dateInput().value).toBe("2026-12-09"));
    expect(sendButton().disabled).toBe(true);
    // A new focus is no resolution.
    fireEvent.blur(numberInput());
    fireEvent.focus(numberInput());
    expect(dialog().getByText(SJ_CHANGED)).toBeDefined();
    expect(sendButton().disabled).toBe(true);

    // Still focused, the warehouse types the server value.
    fireEvent.change(numberInput(), { target: { value: "SJ-B" } });

    await waitFor(() => expect(dialog().queryByText(SJ_CHANGED)).toBeNull());
    expect(dialog().queryByText("Data server: SJ-B")).toBeNull();
    expect(numberInput().getAttribute("aria-invalid")).not.toBe("true");
    await waitFor(() => expect(sendButton().disabled).toBe(false));
  });

  it("an edited date shows the server date; 'Pakai data server' puts it in the field and clears its error", async () => {
    const read = staleWithDelayedRead();
    await waitFor(() => expect(read.reload).toHaveBeenCalledTimes(1));
    fireEvent.focus(dateInput());
    fireEvent.change(dateInput(), { target: { value: "2026-12-07" } });

    read.answer();

    expect(await dialog().findByText(SJ_CHANGED)).toBeDefined();
    expect(dialog().getByText("Data server: 09 Des 2026")).toBeDefined();
    await waitFor(() => expect(numberInput().value).toBe("SJ-B"));
    expect(dialog().queryByRole("button", { name: "Pakai data server untuk nomor SJ" })).toBeNull();
    expect(sendButton().disabled).toBe(true);

    fireEvent.click(serverButton("tanggal SJ"));

    expect(dateInput().value).toBe("2026-12-09");
    expect(dialog().queryByText(SJ_CHANGED)).toBeNull();
    await waitFor(() => expect(sendButton().disabled).toBe(false));
    receiveMock.mockResolvedValueOnce(received());
    fireEvent.click(sendButton());
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(2));
    expect(receiveMock.mock.calls[1]?.[1]).toMatchObject({ expected_version: 4, delivery_note_number: "SJ-B", delivery_note_date: "2026-12-09" });
  });
});

// final-decision BR63 (change 2026-12-22): "Tidak ada nomor SJ" shows only while the Incoming stores no SJ number.
describe("Tidak ada nomor SJ follows the stored SJ number (BR63, ui.md → Terima Fisik dialog)", () => {
  const withoutSj = (overrides: Record<string, unknown> = {}) => stored({ delivery_note_number: null, delivery_note_date: null, ...overrides });
  const sjMark = () => dialog().queryByRole("checkbox", { name: "Tidak ada nomor SJ" });
  beforeEach(() => {
    vi.spyOn(service, "internalBatchSuggestion").mockResolvedValue({ number: "SJ-2612-IMP-005", stored: false });
  });

  it("a stored number that arrives while the dialog is open removes the checkbox and its value; the send carries the number", async () => {
    const reload = vi.fn(async () => true);
    const view = render(<Host incoming={withoutSj()} reload={reload} />, { wrapper: wrapper() });
    enterBoxes();
    fireEvent.click(sjMark()!);
    await waitFor(() => expect(dialog().queryByLabelText(/Nomor SJ/)).toBeNull());

    view.rerender(<Host incoming={withoutSj({ version: 4, delivery_note_number: "SJ-B", delivery_note_date: "2026-12-09" })} reload={reload} />);

    await waitFor(() => expect(sjMark()).toBeNull());
    expect(numberInput().value).toBe("SJ-B");
    expect(dateInput().value).toBe("2026-12-09");
    receiveMock.mockResolvedValueOnce(received());
    fireEvent.click(sendButton());
    await waitFor(() => expect(receiveMock).toHaveBeenCalledTimes(1));
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ delivery_note_number: "SJ-B", delivery_note_date: "2026-12-09" });
    expect(receiveMock.mock.calls[0]?.[1]).not.toHaveProperty("delivery_note_number_absent");
    expect(receiveMock.mock.calls[0]?.[1]).not.toHaveProperty("internal_batch_number");
  });

  it("a held attempt with the mark reopens with the mark checked, also after a read that stores the number", async () => {
    const reload = vi.fn(async () => true);
    const view = render(<Host incoming={withoutSj()} reload={reload} />, { wrapper: wrapper() });
    enterBoxes();
    fireEvent.click(sjMark()!);
    await waitFor(() => expect((dialog().getByRole("textbox", { name: /^Nomor internal/ }) as HTMLInputElement).value).toBe("SJ-2612-IMP-005"));
    receiveMock.mockRejectedValueOnce(new TypeError("Lost"));
    fireEvent.click(sendButton());
    expect(await dialog().findByText(UNCERTAIN)).toBeDefined();

    view.rerender(<Host incoming={withoutSj({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-10" })} reload={reload} open={false} />);
    view.rerender(<Host incoming={withoutSj({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-10" })} reload={reload} />);

    expect(sjMark()?.getAttribute("data-state")).toBe("checked");
    expect(dialog().queryByLabelText(/Nomor SJ/)).toBeNull();
  });
});
