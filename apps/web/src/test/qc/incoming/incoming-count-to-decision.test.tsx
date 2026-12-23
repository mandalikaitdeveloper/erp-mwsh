/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));

import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { leaveUnknown } from "../qc.render";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { draftRead } from "../draft-read";
import { wireDecision } from "./decision.fixtures";
import { click, countIncoming, countLot, dialogText, type } from "./render-count-dialog";

// final-decision BR28 on the real page: the checks of a lot run in any order. Only the services are fakes.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const COUNT_KEYS = ["qc:incoming:read", "qc:incoming:count", "purchase:po:local:read", "purchase:po:local:receive"];
const counted = { version: 3, counted_at: "2026-10-17T11:00:00.000Z", hold_qty: 60,
  sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "PCS", plan_key: "a".repeat(64) } };
const before = countIncoming([countLot("a", 60)]);
const after = countIncoming([countLot("a", 60, counted)], "PCS", 4);
/** The quality check of the lot ended before its count. */
const checked = { decisions: [wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0, sample_defect_qty: 0 })] };
const beforeChecked = countIncoming([countLot("a", 60, checked)]);
const afterChecked = countIncoming([countLot("a", 60, { ...counted, ...checked })], "PCS", 4);
const stops: Array<() => void> = [];

async function openCount(keys: string[], start = before) {
  const store = signInWith(keys);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const read = vi.spyOn(incomingService, "detail").mockResolvedValue(start);
  const count = vi.spyOn(countService, "count").mockResolvedValue(after);
  const decide = vi.spyOn(decisionService, "decide");
  stops.push(watchIncomingScope(client, store), () => client.clear());
  render(<Provider store={store}><QueryClientProvider client={client}><IncomingDetailPage slug="inc-1" /></QueryClientProvider></Provider>);
  fireEvent.click((await screen.findAllByRole("button", { name: "Cek Kuantitas" }))[0]!);
  await draftRead();
  return { read, count, decide };
}
/** 6 box @ 10 with 4 opened boxes: exactly the received 60. */
const enterCount = () => {
  type("Isi per Box", "10");
  type("Jumlah Box Fisik", "6");
};

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { stops.splice(0).forEach((stop) => stop()); });

describe("After Cek Kuantitas (final-decision BR28, AC38)", () => {
  it("AC38 opens Keputusan Akhir when the quality check of the lot is done", async () => {
    const { read, count } = await openCount([...COUNT_KEYS, "qc:incoming:decide", "qc:incoming:release"], beforeChecked);
    enterCount();
    read.mockResolvedValue(afterChecked);
    click("Simpan");

    expect(await screen.findByRole("dialog", { name: "Keputusan Akhir" })).toBeDefined();
    expect(count).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Cek Kuantitas" })).toBeNull();
  });

  it("AC38 stays on the page while the quality check is open, and both buttons show before the count", async () => {
    const { read } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    click("Batal");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "Cek Kualitas" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cek Kuantitas" }));
    await draftRead();
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan");
    await screen.findByText("Cek kualitas tiap lot");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC38 the quality check opens before the count, on the received quantity", async () => {
    await openCount([...COUNT_KEYS, "qc:incoming:decide"], countIncoming([countLot("a", 60), countLot("b", 60)]));
    click("Batal");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // The second row opens its own lot.
    fireEvent.click(screen.getAllByRole("button", { name: "Cek Kualitas" })[1]!);
    const dialog = within(await screen.findByRole("dialog", { name: "Cek Kualitas" }));
    expect(dialog.getByText(/^Cek ke-1 · Jumlah diterima 60/)).toBeDefined();
    expect(dialog.getByRole("combobox", { name: /^Lot 2 dari 2$/ })).toBeDefined();
  });

  it("stays on the detail without the decide key", async () => {
    const { read, count } = await openCount(COUNT_KEYS);
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan");

    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    await screen.findByText("Menunggu cek kualitas");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays on the detail while another lot waits for its count", async () => {
    const two = countIncoming([countLot("a", 60), countLot("b", 60)]);
    const { read, count } = await openCount([...COUNT_KEYS, "qc:incoming:decide"], two);
    enterCount();
    read.mockResolvedValue(countIncoming([countLot("a", 60, counted), countLot("b", 60)], "PCS", 4));
    click("Simpan");

    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    await screen.findByText(/1 lot menunggu cek kuantitas/);
    await act(async () => undefined);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Cek Kualitas" })).toHaveLength(2);
  });

  it("keeps the saved count when the decision is refused", async () => {
    const { read, count, decide } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan");
    await screen.findByText("Cek kualitas tiap lot");
    fireEvent.click(screen.getByRole("button", { name: "Cek Kualitas" }));
    await screen.findByRole("dialog", { name: "Cek Kualitas" });

    decide.mockRejectedValueOnce(new ApiClientError(409, "Status lot berubah", { code: "QC_STATE_INVALID" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Total Issue/ }), { target: { value: "0" } });
    click("Simpan");

    await waitFor(() => expect(decide).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(dialogText()).toContain("Status lot berubah"));
    expect(count).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
  });

  it("does not open the decision when the saved count cannot be read again", async () => {
    const { read } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    enterCount();
    read.mockRejectedValue(new ApiClientError(503, "Unavailable"));
    click("Simpan");

    expect(await screen.findByText("Hitungan tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    expect(screen.queryByRole("dialog")).toBeNull();
    read.mockResolvedValue(after);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await screen.findByText("Cek kualitas tiap lot");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// F2 (r2): the automatic Keputusan Akhir never covers "Ubah Terima Fisik" or an unknown batch save (FS12, DS-M07).
describe("After Cek Kuantitas while Ubah Terima Fisik is open (BR28, ui.md → Uncertain save)", () => {
  const FINAL_KEYS = [...COUNT_KEYS, "qc:incoming:decide", "qc:incoming:release", "qc:incoming:receive"];
  const batchDialog = () => within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));

  /** Saves the last count and holds its refresh; the user opens "Ubah Terima Fisik" and types a batch meanwhile. */
  async function countThenFillBatch() {
    const { read } = await openCount(FINAL_KEYS, beforeChecked);
    let answer: () => void = () => undefined;
    read.mockImplementation(() => new Promise((resolve) => { answer = () => resolve(afterChecked); }));
    enterCount();
    click("Simpan");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Cek Kuantitas" })).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Ubah Terima Fisik" }));
    fireEvent.change(batchDialog().getByRole("textbox", { name: "Batch supplier A" }), { target: { value: "B-2412" } });
    return { answer: () => answer() };
  }
  /** The held read ends; the page shows the counted lot. */
  async function endRead(answer: () => void) {
    await act(async () => answer());
    await screen.findByText("Simpan keputusan akhir dan kirim barang");
    await act(async () => undefined);
  }

  it("a read that ends while the user fills a batch keeps Ubah Terima Fisik and opens no Keputusan Akhir", async () => {
    const { answer } = await countThenFillBatch();

    await endRead(answer);

    expect(screen.queryByRole("dialog", { name: "Keputusan Akhir" })).toBeNull();
    expect(batchDialog().getByRole<HTMLInputElement>("textbox", { name: "Batch supplier A" }).value).toBe("B-2412");
  });

  it("a read that ends while the batch save has an unknown result opens no Keputusan Akhir, also after the batch dialog closed", async () => {
    vi.spyOn(incomingService, "updateSupplierBatches").mockRejectedValue(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    const { answer } = await countThenFillBatch();
    fireEvent.click(batchDialog().getByRole("button", { name: "Simpan" }));
    await batchDialog().findByText("Status penyimpanan belum pasti");
    fireEvent.click(batchDialog().getByRole("button", { name: "Tutup" }));
    await leaveUnknown();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());

    await endRead(answer);

    expect(screen.queryByRole("dialog", { name: "Keputusan Akhir" })).toBeNull();
    expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
  });
});

describe("An unknown count result holds the other writes of the page (ui.md → Uncertain save)", () => {
  it("disables the attachment upload until the result is known", async () => {
    const { count } = await openCount([...COUNT_KEYS, "qc:incoming:create"]);
    count.mockRejectedValueOnce(new TypeError("Lost"));
    enterCount();
    click("Simpan");
    const dialog = within(await screen.findByRole("dialog", { name: "Cek Kuantitas" }));
    await dialog.findByText("Status penyimpanan belum pasti");
    fireEvent.click(dialog.getAllByRole("button", { name: "Tutup" })[0]!);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.mouseDown(screen.getByRole("tab", { name: /Dokumen/ }), { button: 0 });
    expect(screen.getByRole("button", { name: "Tambah Lampiran" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(count).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tambah Lampiran" })).toHaveProperty("disabled", false));
  });
});
