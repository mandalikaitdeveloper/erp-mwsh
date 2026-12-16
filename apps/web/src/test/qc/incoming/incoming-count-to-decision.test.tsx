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

import { ApiClientError } from "@/lib/api";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as countService from "@/features/qc/incoming/incoming-count.service";
import * as decisionService from "@/features/qc/incoming/incoming-decision.service";
import { watchIncomingScope } from "@/features/qc/incoming/incoming-scope";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { click, countIncoming, countLot, dialogText, type } from "./render-count-dialog";

// BR35 and AC41 on the real page: only the services are fakes.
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
const stops: Array<() => void> = [];

async function openCount(keys: string[], start = before) {
  const store = signInWith(keys);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const read = vi.spyOn(incomingService, "detail").mockResolvedValue(start);
  const count = vi.spyOn(countService, "count").mockResolvedValue(after);
  const decide = vi.spyOn(decisionService, "decide");
  stops.push(watchIncomingScope(client, store), () => client.clear());
  render(<Provider store={store}><QueryClientProvider client={client}><IncomingDetailPage slug="inc-1" /></QueryClientProvider></Provider>);
  fireEvent.click(await screen.findByRole("button", { name: "Hitung Kuantitas" }));
  return { read, count, decide };
}
/** 6 box @ 10 with 4 opened boxes: exactly the received 60. */
const enterCount = () => {
  type("Isi per Box", "10");
  type("Jumlah Box Fisik", "6");
  type("Jumlah Box Dibuka", "4");
};

beforeEach(() => { vi.restoreAllMocks(); });
afterEach(() => { stops.splice(0).forEach((stop) => stop()); });

describe("From Hitung Kuantitas to Keputusan Kualitas (AC41, BR35)", () => {
  it("opens the decision of the counted lot after the last count", async () => {
    const { read, count } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan Hitung");

    const dialog = await screen.findByRole("dialog", { name: "Keputusan Kualitas" });
    expect(within(dialog).getByText(/A\b/, { selector: "legend, legend *, strong, span" })).toBeDefined();
    expect(count).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Hitung Kuantitas" })).toBeNull();
  });

  it("stays on the detail without the decide key", async () => {
    const { read, count } = await openCount(COUNT_KEYS);
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan Hitung");

    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    await screen.findByText("Menunggu keputusan kualitas");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays on the detail while another lot waits for its count", async () => {
    const two = countIncoming([countLot("a", 60), countLot("b", 60)]);
    const { read, count } = await openCount([...COUNT_KEYS, "qc:incoming:decide"], two);
    enterCount();
    read.mockResolvedValue(countIncoming([countLot("a", 60, counted), countLot("b", 60)], "PCS", 4));
    click("Simpan");

    await waitFor(() => expect(count).toHaveBeenCalledTimes(1));
    await screen.findByText(/1 lot belum dihitung/);
    await act(async () => undefined);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Keputusan Kualitas" })).toBeDefined();
  });

  it("keeps the saved count when the decision is refused", async () => {
    const { read, count, decide } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    enterCount();
    read.mockResolvedValue(after);
    click("Simpan Hitung");
    await screen.findByRole("dialog", { name: "Keputusan Kualitas" });

    decide.mockRejectedValueOnce(new ApiClientError(409, "Status lot berubah", { code: "QC_STATE_INVALID" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Putuskan lot ini" }));
    click("Simpan");

    await waitFor(() => expect(decide).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(dialogText()).toContain("Status lot berubah"));
    expect(count).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Belum dihitung")).toBeNull();
  });

  it("does not open the decision when the saved count cannot be read again", async () => {
    const { read } = await openCount([...COUNT_KEYS, "qc:incoming:decide"]);
    enterCount();
    read.mockRejectedValue(new ApiClientError(503, "Unavailable"));
    click("Simpan Hitung");

    expect(await screen.findByText("Hitungan tersimpan. Data terbaru gagal dimuat.")).toBeDefined();
    expect(screen.queryByRole("dialog")).toBeNull();
    read.mockResolvedValue(after);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await screen.findByText("Tentukan jumlah GOOD dan REJECT");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("An unknown count result holds the other writes of the page (ui.md → Uncertain save)", () => {
  it("disables the attachment upload until the result is known", async () => {
    const { count } = await openCount([...COUNT_KEYS, "qc:incoming:create"]);
    count.mockRejectedValueOnce(new TypeError("Lost"));
    enterCount();
    click("Simpan Hitung");
    const dialog = within(await screen.findByRole("dialog", { name: "Hitung Kuantitas" }));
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
