/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { wireIncoming, wireItemFields } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";

// DS-O04: a refused save of Terima Fisik moves the focus to the first field with an error, in reading order. This file uses the
// real date picker and select: each must take the focus itself (L583: every check names the exact element).
// A preview whose file never finishes loading.
vi.mock("@/features/qc/attachment/use.attachment", () => ({ useAttachmentDownload: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: true }) }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const attachment = (slug: string, document_type: "PACKING_LIST" | "DELIVERY_NOTE") => ({
  slug, owner_type: "INCOMING", document_type, title: slug, original_name: `${slug}.pdf`, mime_type: "application/pdf", size_bytes: 2048,
  uploaded_by: "purchase@example.com", created_at: "2026-12-08T03:00:00.000Z", deleted_at: null,
});
const PACKING_LIST = attachment("pl-1", "PACKING_LIST");
const DELIVERY_NOTE = attachment("sj-1", "DELIVERY_NOTE");
const incomingOf = (fields: Record<string, unknown> = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming, status: "AWAITING_RECEIPT", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", received_on: null, timeline: [],
  items: [{
    slug: "item-a", po_item_slug: "po-item-a", ...wireItemFields({ sku: "RM-A", name: "Bahan A", unit: "KG" }), item_unit_qty: 100,
    delivery_note_qty: 100, allocated_qty: 100, received_qty: 0, accepted_qty: 0, difference_qty: 0, lots: [],
  }],
  attachments: [DELIVERY_NOTE, PACKING_LIST],
  ...fields,
});

let receiveMock: MockInstance<typeof service.receive>;

type HostProps = { incoming: ResponseQCIncomingDTO; open?: boolean };
function Host({ incoming, open = true }: HostProps) {
  const receive = useIncomingReceive(incoming.slug, useIncomingReceiveSlot());
  return <IncomingReceiveDialog open={open} onOpenChange={vi.fn()} incoming={incoming} receive={receive} reload={async () => true} canPreview />;
}
const show = (fields?: Record<string, unknown>) => render(<Host incoming={incomingOf(fields)} />, { wrapper: setupQueryClient().wrapper });
const dialog = () => within(screen.getByRole("dialog"));
const boxCount = () => dialog().getByRole("spinbutton", { name: "Jumlah Box Bahan A" });
const enterBoxes = (count = "10") => {
  fireEvent.change(dialog().getByRole("spinbutton", { name: "Isi per Box Bahan A" }), { target: { value: "10" } });
  fireEvent.change(boxCount(), { target: { value: count } });
};
const save = () => {
  const button = dialog().getByRole("button", { name: "Terima ke Gudang QC" });
  button.focus();
  fireEvent.click(button);
};
const focused = (element: () => Element) => waitFor(() => expect(document.activeElement).toBe(element()));
const refuse = (status: number, message: string, body: Record<string, unknown>) => receiveMock.mockRejectedValueOnce(new ApiClientError(status, message, body));

beforeEach(() => {
  receiveMock = vi.spyOn(service, "receive");
  vi.spyOn(service, "destinationWarehouses").mockResolvedValue([{ slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" }]);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Terima Fisik: a refusal of the form focuses its first field (DS-O04)", () => {
  it("the missing Packing List comes first, before every other error", async () => {
    show({ delivery_note_number: null, delivery_note_date: null, attachments: [] });
    save();
    await focused(() => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Packing List$/ }));
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("a second save without the Packing List focuses its button again, and the button names the error", async () => {
    show({ attachments: [DELIVERY_NOTE] });
    const button = () => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Packing List$/ });
    save();
    await focused(button);
    save();
    await focused(button);
    expect(document.getElementById(button().getAttribute("aria-describedby") ?? "")?.textContent).toBe("File Packing List wajib diunggah");
  });

  it("then Nomor SJ", async () => {
    show({ delivery_note_number: null, delivery_note_date: null, attachments: [PACKING_LIST] });
    save();
    await focused(() => dialog().getByRole("textbox", { name: /^Nomor SJ/ }));
  });

  it("then Tanggal SJ", async () => {
    show({ delivery_note_date: null, attachments: [PACKING_LIST] });
    save();
    await focused(() => dialog().getByRole("button", { name: "Tanggal SJ" }));
  });

  it("then the Surat Jalan file", async () => {
    show({ attachments: [PACKING_LIST] });
    save();
    await focused(() => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Surat Jalan$/ }));
  });

  it("then the box line", async () => {
    show();
    save();
    await focused(boxCount);
  });

  it("a second refused save focuses the field again", async () => {
    show();
    save();
    await focused(boxCount);
    save();
    await focused(boxCount);
  });
});

// "Tidak ada nomor SJ" (final-decision BR63–BR66): the field "Nomor internal" stands below the Surat Jalan part and above the
// box lines. Without a session no suggestion is read, so the field starts empty.
describe("Terima Fisik with Tidak ada nomor SJ: a refusal focuses its first field (DS-O04)", () => {
  const numberField = () => dialog().getByRole("textbox", { name: /^Nomor internal/ });
  const markSjAbsent = async () => {
    fireEvent.click(dialog().getByRole("checkbox", { name: "Tidak ada nomor SJ" }));
    await waitFor(() => expect(numberField()).toBeDefined());
  };
  const typeNumber = (value: string) => fireEvent.change(numberField(), { target: { value } });

  it("AC91: only the Packing List file is missing: its button takes the focus", async () => {
    show({ delivery_note_number: null, delivery_note_date: null, attachments: [] });
    await markSjAbsent();
    typeNumber("SJ-2612-IMP-005");
    enterBoxes();
    save();
    await focused(() => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Packing List$/ }));
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("the missing Packing List comes before an empty Nomor internal", async () => {
    show({ delivery_note_number: null, delivery_note_date: null, attachments: [] });
    await markSjAbsent();
    save();
    await focused(() => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Packing List$/ }));
  });

  it("BR66: the missing Surat Jalan file takes the focus before an empty Nomor internal", async () => {
    show({ delivery_note_number: null, delivery_note_date: null, attachments: [PACKING_LIST] });
    await markSjAbsent();
    save();
    await focused(() => dialog().getByRole("button", { name: /^Pilih file\s*Tambah file Surat Jalan$/ }));
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("AC93: an empty Nomor internal takes the focus before the box line", async () => {
    show({ delivery_note_number: null, delivery_note_date: null });
    await markSjAbsent();
    save();
    await focused(numberField);
    expect(receiveMock).not.toHaveBeenCalled();
  });

  it("AC93: QC_INTERNAL_BATCH_TAKEN focuses Nomor internal after the form opens again", async () => {
    refuse(400, "Nomor SJ-2612-IMP-004 sudah dipakai", {
      code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message: "Nomor SJ-2612-IMP-004 sudah dipakai" }],
    });
    show({ delivery_note_number: null, delivery_note_date: null });
    await markSjAbsent();
    typeNumber("SJ-2612-IMP-004");
    enterBoxes();
    save();
    expect(await dialog().findByText("Nomor SJ-2612-IMP-004 sudah dipakai")).toBeDefined();
    expect(receiveMock.mock.calls[0]?.[1]).toMatchObject({ delivery_note_number_absent: true, internal_batch_number: "SJ-2612-IMP-004" });
    await focused(numberField);
  });
});

describe("Terima Fisik: a refusal of the server focuses its first field (DS-O04)", () => {
  it("the receive date, after the form opens again", async () => {
    refuse(400, "Tanggal terima tidak boleh sebelum tanggal SJ", { code: "STOCK_DATE_INVALID" });
    show();
    enterBoxes();
    save();
    expect(await dialog().findByText("Tanggal terima tidak boleh sebelum tanggal SJ")).toBeDefined();
    await focused(() => dialog().getByRole("button", { name: "Tanggal terima fisik" }));
  });

  it("the select of the destination warehouse", async () => {
    refuse(422, "Gudang tidak boleh dipilih", { code: "QC_DESTINATION_NOT_ALLOWED", details: [{ path: ["items", 0, "destination_warehouse_slug"], message: "Gudang tidak boleh dipilih" }] });
    show({ coverage_rule: "DIRECT" });
    enterBoxes();
    save();
    expect(await dialog().findByText("Gudang tidak boleh dipilih")).toBeDefined();
    await focused(() => dialog().getByRole("combobox", { name: /Gudang sesudah QC Bahan A/ }));
  });

  it("the select waits for the warehouse list, then takes the focus", async () => {
    let load: (list: Awaited<ReturnType<typeof service.destinationWarehouses>>) => void = () => undefined;
    vi.mocked(service.destinationWarehouses).mockReturnValue(new Promise((resolve) => { load = resolve; }));
    refuse(422, "Gudang tidak boleh dipilih", { code: "QC_DESTINATION_NOT_ALLOWED", details: [{ path: ["items", 0, "destination_warehouse_slug"], message: "Gudang tidak boleh dipilih" }] });
    show({ coverage_rule: "DIRECT" });
    enterBoxes();
    save();
    expect(await dialog().findByText("Gudang tidak boleh dipilih")).toBeDefined();
    const select = () => dialog().getByRole("combobox", { name: /Gudang sesudah QC Bahan A/ });
    expect(select().matches(":disabled")).toBe(true);
    load([{ slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" }]);
    await waitFor(() => expect(select().matches(":disabled")).toBe(false));
    await focused(select);
  });

  it("the select waits for an open file preview, and takes the focus after the preview closes", async () => {
    let load: (list: Awaited<ReturnType<typeof service.destinationWarehouses>>) => void = () => undefined;
    vi.mocked(service.destinationWarehouses).mockReturnValue(new Promise((resolve) => { load = resolve; }));
    refuse(422, "Gudang tidak boleh dipilih", { code: "QC_DESTINATION_NOT_ALLOWED", details: [{ path: ["items", 0, "destination_warehouse_slug"], message: "Gudang tidak boleh dipilih" }] });
    show({ coverage_rule: "DIRECT" });
    enterBoxes();
    save();
    expect(await dialog().findByText("Gudang tidak boleh dipilih")).toBeDefined();
    const opener = dialog().getByRole("button", { name: /pl-1/ });
    opener.focus();
    fireEvent.click(opener);
    const preview = await screen.findByRole("dialog", { name: "Pratinjau Lampiran" });
    load([{ slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" }]);
    const select = () => screen.getByRole("combobox", { name: /Gudang sesudah QC Bahan A/, hidden: true });
    await waitFor(() => expect(select().matches(":disabled")).toBe(false));
    expect(preview.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(preview).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pratinjau Lampiran" })).toBeNull());
    await focused(select);
    // Radix gives the focus back in a timer after the unmount; the select must still hold it then.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(document.activeElement).toBe(select());
  });

  it("a request that still waits ends with the dialog, also while its exit animation runs", async () => {
    // The exit animation of the browser: the form stays in the page after the close.
    const computed = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = computed(element, pseudo);
      return new Proxy(style, { get: (target, key) => {
        if (key === "animationName") return element.getAttribute("data-state") === "closed" ? "exit" : "enter";
        const value: unknown = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      } });
    });
    let load: (list: Awaited<ReturnType<typeof service.destinationWarehouses>>) => void = () => undefined;
    vi.mocked(service.destinationWarehouses).mockReturnValue(new Promise((resolve) => { load = resolve; }));
    refuse(422, "Gudang tidak boleh dipilih", { code: "QC_DESTINATION_NOT_ALLOWED", details: [{ path: ["items", 0, "destination_warehouse_slug"], message: "Gudang tidak boleh dipilih" }] });
    const incoming = incomingOf({ coverage_rule: "DIRECT" });
    const view = render(<Host incoming={incoming} />, { wrapper: setupQueryClient().wrapper });
    enterBoxes();
    save();
    expect(await dialog().findByText("Gudang tidak boleh dipilih")).toBeDefined();
    view.rerender(<Host incoming={incoming} open={false} />);
    const select = () => screen.getByRole("combobox", { name: /Gudang sesudah QC Bahan A/, hidden: true });
    const closing = select();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    load([{ slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" }]);
    await waitFor(() => expect(closing.matches(":disabled")).toBe(false));
    expect(focus.mock.contexts).not.toContain(closing);
  });

  it("a refusal after the 110% question focuses its field, not the button that opened the question", async () => {
    refuse(400, "Tanggal terima tidak boleh sebelum tanggal SJ", { code: "STOCK_DATE_INVALID" });
    show();
    enterBoxes("12");
    const reason = dialog().queryByRole("textbox", { name: /^Alasan kelebihan terima/ });
    if (reason) fireEvent.change(reason, { target: { value: "Kirim lebih" } });
    save();
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Simpan jumlah di atas 110%?" })).getByRole("button", { name: "Simpan" }));
    await screen.findByText("Tanggal terima tidak boleh sebelum tanggal SJ");
    await focused(() => dialog().getByRole("button", { name: "Tanggal terima fisik" }));
    expect(receiveMock).toHaveBeenCalledTimes(1);
  });

  it("an error without a field focuses the message of the form", async () => {
    refuse(409, "Stock opname sedang berjalan", { code: "STOCK_OPNAME_ACTIVE" });
    show();
    enterBoxes();
    save();
    const message = await dialog().findByText("Stock opname sedang berjalan");
    await focused(() => message.closest("[data-form-error]")!);
  });
});
