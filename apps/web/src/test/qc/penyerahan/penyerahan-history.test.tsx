/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ listLots: vi.fn(), list: vi.fn(), detail: vi.fn(), create: vi.fn(), reverse: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useBlocker: () => ({ status: "idle" }),
  Link: ({ children, to, params }: { children: ReactNode; to: string; params?: Record<string, string> }) => <a href={to.replace("$slug", params?.slug ?? "")}>{children}</a>,
}));

import { ApiClientError } from "@/lib/api";
import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { wireItemFields } from "../qc.fixtures";
import { FG_WAREHOUSE, documentOf, documentPage, lotPage, wireDocument, wireLine, wireReversed, wireSent } from "./penyerahan.fixtures";
import { READER, block, onSearch, openPage, tableRow } from "./penyerahan.render";

const list = vi.mocked(penyerahanService.list);
const detail = vi.mocked(penyerahanService.detail);
afterEach(() => { vi.resetAllMocks(); });

describe("tab Riwayat (AC18)", () => {
  const VALUES = { Tanggal: "16 Des 2026", "Gudang tujuan": "Kandangan", "Jumlah lot": "1", "Diserahkan oleh": "sari@example.com", Status: "Diterima gudang" };

  it("lists every document, also a reversed one, in the table and in the blocks", async () => {
    list.mockResolvedValue(documentPage([wireDocument(), wireReversed({ slug: "qch-2", handover_number: "QCH-202612-00002" })]));
    openPage(READER, { tab: "history" });
    const { row, values } = await tableRow(/QCH-202612-00001/);
    expect(values).toEqual({ Nomor: "QCH-202612-00001", ...VALUES });
    expect(within(row).getByRole("link").getAttribute("href")).toBe("/qc/penyerahan/qch-1");
    expect((await tableRow(/QCH-202612-00002/)).values.Status).toBe("Dibatalkan");
    expect(block("Penyerahan", /QCH-202612-00001/).values).toEqual(VALUES);
    expect(screen.getByText("2 penyerahan")).toBeTruthy();
    expect(list.mock.calls).toEqual([[{ page: 1, take: 25 }]]);
  });

  it("opens from the other tab without its filter", async () => {
    vi.mocked(penyerahanService.listLots).mockResolvedValue(lotPage([]));
    list.mockResolvedValue(documentPage([]));
    openPage(READER, { status: "HOLD", page: 2, take: 50 });
    const tab = screen.getByRole("tab", { name: "Riwayat" });
    fireEvent.mouseDown(tab, { button: 0 });
    expect(onSearch).toHaveBeenLastCalledWith({ tab: "history", page: 1, take: 50 });
    expect(await screen.findByText("Belum ada penyerahan.")).toBeTruthy();
    expect(list.mock.calls).toEqual([[{ page: 1, take: 50 }]]);
  });

  it("DS-G06 no match and a failed read have their own text", async () => {
    list.mockResolvedValue(documentPage([]));
    openPage(READER, { tab: "history", status: "REVERSED" });
    expect(await screen.findByText("Tidak ada penyerahan yang cocok.")).toBeTruthy();
    list.mockRejectedValue(new ApiClientError(500, "x"));
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    expect(await screen.findByText("Gagal memuat riwayat penyerahan.")).toBeTruthy();
  });
});

describe("tab Menunggu Diterima (final-decision BR37)", () => {
  it("lists only the sent documents, without a status, and its reset keeps them", async () => {
    list.mockResolvedValue(documentPage([wireSent({ items: undefined })]));
    openPage(READER, { tab: "waiting", search: "QCH" });
    expect((await tableRow(/QCH-202612-00001/)).values).toEqual({ Nomor: "QCH-202612-00001", Tanggal: "16 Des 2026", "Gudang tujuan": "Kandangan", "Jumlah lot": "1", "Diserahkan oleh": "sari@example.com" });
    expect(screen.queryByRole("combobox", { name: "Filter status" })).toBeNull();
    expect(list.mock.calls).toEqual([[{ page: 1, take: 25, search: "QCH", status: "SENT" }]]);
    fireEvent.click(screen.getByRole("button", { name: /Reset/ }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ page: 1, take: 25, search: undefined, status: "SENT" }));
  });

  it("an empty tab says that nothing waits", async () => {
    list.mockResolvedValue(documentPage([]));
    openPage(READER, { tab: "waiting" });
    expect(await screen.findByText("Tidak ada barang yang menunggu diterima.")).toBeTruthy();
  });
});

describe("detail (AC18, AC19)", () => {
  const open = (grants = READER) => render(<Provider store={signInWith(grants)}><PenyerahanDetailPage slug="qch-1" /></Provider>, { wrapper: setupQueryClient().wrapper });

  it("shows the number, the date, both warehouses, who, and the line with 982", async () => {
    detail.mockResolvedValue(documentOf());
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "QCH-202612-00001" })).toBeTruthy();
    for (const value of ["Diterima gudang", "16 Des 2026", "Gudang QC", "Kandangan", "sari@example.com"]) expect(screen.getByText(value)).toBeTruthy();
    const line = { PO: "PO-0012", Batch: "B-77", Jumlah: "982 Pcs", Diterima: "982 Pcs" };
    expect((await tableRow(/LOT-0012/)).values).toEqual({ "Lot / Item": "LOT-0012BOX PARFUM", ...line });
    expect(block("Lot", /LOT-0012/).values).toEqual(line);
    expect(screen.queryByText(/Dibatalkan oleh/)).toBeNull();
  });

  it("shows the FG item of a line without an FG pair, and who reversed the document with the reason (BR13)", async () => {
    detail.mockResolvedValue(documentOf({ ...wireReversed(), destination_warehouse: FG_WAREHOUSE, items: [wireLine({ ...wireItemFields({ sku: "FG01", name: "KT SAKURA", type: "FG", unit: "Pcs" }) })] }));
    open();
    expect((await tableRow(/LOT-0012/)).values["Lot / Item"]).toBe("LOT-0012KT SAKURA");
    expect(screen.getByText(/^Dibatalkan oleh kepala@example.com .*: Salah gudang$/)).toBeTruthy();
  });

  it("a missing document has its own text, and a failed read can be tried again", async () => {
    detail.mockRejectedValueOnce(new ApiClientError(404, "x"));
    const { unmount } = open();
    expect(await screen.findByText("Penyerahan tidak ditemukan atau tidak dapat diakses.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    unmount();
    detail.mockRejectedValueOnce(new ApiClientError(500, "x")).mockResolvedValue(documentOf());
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Coba lagi" }));
    await waitFor(() => expect(screen.getByText("QCH-202612-00001")).toBeTruthy());
  });
});
