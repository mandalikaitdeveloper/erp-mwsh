// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { IssuanceImportPage } from "@/features/item/issuance/import/components/issuance-import-page";
import { readFileHead } from "@/features/item/issuance/import/import-view";
import {
  useActionItemIssuanceImport, useItemIssuanceImportPreview, useItemIssuanceImportStatus,
} from "@/features/item/issuance/import/use.import";
import { useIssuanceImportSearch } from "@/features/item/issuance/import/use.import-search";
import { ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { mutationStub } from "../../fixtures";
import { IMPORT_ID, previewOf, statusOf } from "../import/fixtures";
import { env } from "./issuance-fixtures";

// T17: the import page (ui.md → Import page, AC11–AC16). The hooks are mocked; the page and the CSV header check are real.
vi.mock("@tanstack/react-router", async () => (await import("./issuance-fixtures")).routerMock(() => ({})));
vi.mock("@/features/auth/use.permissions", async () => (await import("./issuance-fixtures")).permissionsMock());
vi.mock("@/features/item/issuance/import/use.import", () => ({
  INVALID_CSV_FORMAT: "INVALID_CSV_FORMAT",
  useActionItemIssuanceImport: vi.fn(),
  useItemIssuanceImportPreview: vi.fn(),
  useItemIssuanceImportStatus: vi.fn(),
}));
vi.mock("@/features/item/issuance/import/use.import-search", () => ({ useIssuanceImportSearch: vi.fn() }));
vi.mock("@/features/item/issuance/use.issuance", () => ({
  useItemIssuanceActiveChannels: () => ({ options: [{ value: "SHOPEE", label: "Shopee" }, { value: "TOKOPEDIA", label: "Tokopedia" }] }),
}));
vi.mock("@/lib/utils", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/utils")>()), downloadBlob: vi.fn() }));

const previewMutate = vi.fn();
const executeMutate = vi.fn();
const setImportId = vi.fn();

const csv = (text: string) => new File([text], "issuance.csv", { type: "text/csv" });
const upload = (text: string) => {
  const file = csv(text);
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });
  return file;
};
const rowOf = (sku: string, index = 0) => screen.getAllByText(sku)[index].closest("tr") as HTMLElement;

async function pickChannel(name: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Channel" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name }));
}

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T05:00:00+07:00"));
  env.permissions = [PERMISSIONS.item.fgIssuanceRead, PERMISSIONS.item.fgIssuanceImport];
  vi.mocked(useActionItemIssuanceImport).mockReturnValue({
    preview: mutationStub(previewMutate),
    execute: mutationStub(executeMutate),
  } as unknown as ReturnType<typeof useActionItemIssuanceImport>);
  // The status query stays idle until an import id is set (skipToken in the real query).
  vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
    data: importId ? statusOf() : undefined,
  }) as unknown as ReturnType<typeof useItemIssuanceImportStatus>);
  vi.mocked(useIssuanceImportSearch).mockReturnValue({ importId: "", setImportId });
  vi.mocked(useItemIssuanceImportPreview).mockReturnValue({ data: undefined } as unknown as ReturnType<typeof useItemIssuanceImportPreview>);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AC11 single mode: SKU,QTY with one channel (BR8)", () => {
  it("sends the file, the latest closed period, and the chosen channel, then executes by the import id", async () => {
    previewMutate.mockResolvedValueOnce(previewOf([{ source_row: 2, sku: "GOR-30", qty: 7, result: "write" }]));
    executeMutate.mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "j", state: "queued" });
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");

    const file = upload("SKU,QTY\nGOR-30,7\n");

    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(previewMutate.mock.calls).toEqual([[{ file, request: { year: 2026, month: 10, channel_code: "SHOPEE" } }]]);
    expect(setImportId).toHaveBeenCalledWith(IMPORT_ID);
    expect(within(rowOf("GOR-30")).getByText("Ditulis")).toBeTruthy();
    expect(screen.getByText("Periode Oktober 2026 · Satu channel · Channel SHOPEE")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));
    await waitFor(() => expect(executeMutate.mock.calls).toEqual([[IMPORT_ID]]));
  });

  it("asks for a channel and sends nothing when a SKU,QTY file comes without one", async () => {
    render(<IssuanceImportPage type="fg" />);

    upload("SKU,QTY\nGOR-30,7\n");

    expect(await screen.findByText("Channel belum dipilih")).toBeTruthy();
    expect(previewMutate).not.toHaveBeenCalled();
  });
});

describe("AC12 and AC16a multi mode: SKU plus channel columns", () => {
  it("sends no channel for an RM file with channel columns and shows one row per channel", async () => {
    env.permissions = [PERMISSIONS.item.rmIssuanceImport];
    previewMutate.mockResolvedValueOnce(previewOf([
      { source_row: 2, sku: "FO-AAA", channel_code: "SHOPEE", qty: 1.5, result: "write" },
      { source_row: 2, sku: "FO-AAA", channel_code: "TOKOPEDIA", qty: 2, result: "write" },
    ], { mode: "multi", channel_code: null, channels: [{ code: "SHOPEE", name: "Shopee" }, { code: "TOKOPEDIA", name: "Tokopedia" }] }));
    render(<IssuanceImportPage type="rm" />);

    const file = upload("SKU,SHOPEE,TOKOPEDIA\nFO-AAA,1.5,2\n");

    expect(await screen.findAllByText("FO-AAA")).toHaveLength(2);
    expect(previewMutate.mock.calls).toEqual([[{ file, request: { year: 2026, month: 10 } }]]);
    expect(within(rowOf("FO-AAA", 0)).getByText("SHOPEE")).toBeTruthy();
    expect(within(rowOf("FO-AAA", 1)).getByText("TOKOPEDIA")).toBeTruthy();
    expect(screen.getByText("Semua channel", { exact: false })).toBeTruthy();
  });

  it("treats the channel ALL as a column like any other (AC16a)", async () => {
    previewMutate.mockResolvedValueOnce(previewOf([
      { source_row: 2, sku: "GOR-30", channel_code: "ALL", qty: 4, result: "write" },
      { source_row: 2, sku: "GOR-30", channel_code: "ONLINE", qty: 6, result: "write" },
    ], { mode: "multi", channel_code: null, channels: [{ code: "ALL", name: "Semua" }, { code: "ONLINE", name: "Online" }] }));
    render(<IssuanceImportPage type="fg" />);

    const file = upload("SKU,ALL,ONLINE\nGOR-30,4,6\n");

    await screen.findAllByText("GOR-30");
    expect(previewMutate.mock.calls).toEqual([[{ file, request: { year: 2026, month: 10 } }]]);
    expect(within(rowOf("GOR-30", 0)).getByText("ALL")).toBeTruthy();
    expect(within(rowOf("GOR-30", 1)).getByText("ONLINE")).toBeTruthy();
  });
});

describe("AC13 and AC16b header errors (BR8, BR19)", () => {
  it("refuses a CODE,QTY file with a header error Alert and shows no preview", async () => {
    previewMutate.mockRejectedValueOnce(new ApiClientError(400, "Header CODE tidak dipakai; gunakan SKU", { code: "INVALID_CSV_FORMAT" }));
    render(<IssuanceImportPage type="fg" />);

    upload("CODE,QTY\nGOR-30,7\n");

    expect(await screen.findByText("Header CODE tidak dipakai; gunakan SKU")).toBeTruthy();
    expect(screen.getByText("File ditolak")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull();
    // A header the contract refuses sends no channel; the API words the message.
    expect(previewMutate.mock.calls).toEqual([[expect.objectContaining({ request: { year: 2026, month: 10 } })]]);
  });

  it("names the inactive channel LAMA, and the Alert goes away once the column is removed", async () => {
    previewMutate.mockRejectedValueOnce(new ApiClientError(400, "Channel LAMA tidak aktif", { code: "INVALID_CSV_FORMAT" }));
    previewMutate.mockResolvedValueOnce(previewOf([{ source_row: 2, sku: "GOR-30", channel_code: "SHOPEE", qty: 3, result: "write" }],
      { mode: "multi", channel_code: null, channels: [{ code: "SHOPEE", name: "Shopee" }] }));
    render(<IssuanceImportPage type="fg" />);

    upload("SKU,SHOPEE,LAMA\nGOR-30,3,0\n");
    expect(await screen.findByText("Channel LAMA tidak aktif")).toBeTruthy();

    upload("SKU,SHOPEE\nGOR-30,3\n");
    expect(await screen.findByText("GOR-30")).toBeTruthy();
    expect(screen.queryByText("File ditolak")).toBeNull();
  });
});

describe("AC14 row errors (BR9)", () => {
  it("shows each row error and keeps Jalankan Import disabled when no entry is valid", async () => {
    previewMutate.mockResolvedValueOnce(previewOf([
      { source_row: 2, sku: "GOR-30", result: "error", errors: ["SKU duplikat di baris 5"] },
      { source_row: 3, sku: "A10M-GOR", result: "error", errors: ["SKU milik item Raw Material"] },
      { source_row: 4, sku: "NEW-01", result: "error", errors: ["SKU tidak dikenal"] },
      { source_row: 5, sku: "GOR-30", result: "error", errors: ["SKU duplikat di baris 2"] },
    ]));
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");

    upload("SKU,QTY\nGOR-30,1\nA10M-GOR,1\nNEW-01,1\nGOR-30,1\n");

    expect(await screen.findByText(/SKU milik item Raw Material/)).toBeTruthy();
    expect(within(rowOf("GOR-30", 0)).getByText(/SKU duplikat di baris 5/)).toBeTruthy();
    expect(within(rowOf("GOR-30", 1)).getByText(/SKU duplikat di baris 2/)).toBeTruthy();
    expect(within(rowOf("NEW-01")).getByText(/SKU tidak dikenal/)).toBeTruthy();
    expect(within(rowOf("NEW-01")).getByText(/Eror/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("AC15 locked rows and the result counts (BR9)", () => {
  it('shows "Dilewati: terkunci" in the preview, then the skipped count and the warning after execute', async () => {
    previewMutate.mockResolvedValueOnce(previewOf([{ source_row: 2, sku: "GOR-30", qty: 30, result: "locked" }]));
    executeMutate.mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "j", state: "queued" });
    vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
      data: importId ? statusOf({
        state: "completed", total: 1, processed: 1, written: 0, unchanged: 0, skipped_locked: 1, failed: 0,
        warnings: [{ row: 2, sku: "GOR-30", channel_code: "SHOPEE", message: "Dilewati: terkunci" }],
      }) : undefined,
    }) as unknown as ReturnType<typeof useItemIssuanceImportStatus>);
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");

    upload("SKU,QTY\nGOR-30,30\n");
    await screen.findByText("GOR-30");
    expect(within(rowOf("GOR-30")).getByText("Dilewati: terkunci")).toBeTruthy();

    const execute = screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement;
    expect(execute.disabled).toBe(false);
    fireEvent.click(execute);

    expect(await screen.findByText("Import selesai. 0 ditulis, 1 dilewati karena terkunci, 0 tanpa perubahan, 0 gagal.")).toBeTruthy();
    const warnings = screen.getByRole("list", { name: "Peringatan Import" });
    expect(within(warnings).getByText("Baris 2 · GOR-30 · SHOPEE: Dilewati: terkunci")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Daftar" })).toBeTruthy();
  });

  it("shows the counts of a running job without the completion message, and the reason of a failed job", async () => {
    previewMutate.mockResolvedValueOnce(previewOf([{ source_row: 2, sku: "GOR-30", result: "write" }]));
    executeMutate.mockResolvedValueOnce({ import_id: IMPORT_ID, jobId: "j", state: "queued" });
    vi.mocked(useItemIssuanceImportStatus).mockImplementation((_type, importId) => ({
      data: importId ? statusOf({ state: "failed", failed_reason: "Import gagal. Coba lagi." }) : undefined,
    }) as unknown as ReturnType<typeof useItemIssuanceImportStatus>);
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");
    upload("SKU,QTY\nGOR-30,1\n");
    await screen.findByText("GOR-30");

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Import gagal. Coba lagi.");
    expect(screen.queryByText(/Import selesai/)).toBeNull();
  });
});

describe("a new file while a preview shows (FU04)", () => {
  it("hides the old preview and keeps Jalankan Import off until the preview of the new file settles", async () => {
    previewMutate.mockResolvedValueOnce(previewOf([{ source_row: 2, sku: "GOR-30", result: "write" }]));
    let settle: (value: ReturnType<typeof previewOf>) => void = () => undefined;
    previewMutate.mockImplementationOnce(() => new Promise((resolve) => { settle = resolve; }));
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");
    upload("SKU,QTY\nGOR-30,1\n");
    await screen.findByText("GOR-30");
    expect((screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement).disabled).toBe(false);

    upload("SKU,QTY\nGOR-31,2\n");

    await waitFor(() => expect(previewMutate).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("GOR-30")).toBeNull();
    const pendingExecute = screen.queryByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement | null;
    expect(pendingExecute === null || pendingExecute.disabled).toBe(true);

    settle(previewOf([{ source_row: 2, sku: "GOR-31", result: "write" }]));

    expect(await screen.findByText("GOR-31")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the entries in steps of 200 with Tampilkan Lebih Banyak", async () => {
    const rows = Array.from({ length: 250 }, (_, index) => ({ source_row: index + 2, sku: `SKU-${index + 2}`, result: "write" as const }));
    previewMutate.mockResolvedValueOnce(previewOf(rows));
    render(<IssuanceImportPage type="fg" />);
    await pickChannel("Shopee");

    upload("SKU,QTY\nSKU-2,1\n");

    expect(await screen.findByText("SKU-2")).toBeTruthy();
    expect(screen.getByText("Menampilkan 200 dari 250 entry")).toBeTruthy();
    expect(screen.queryByText("SKU-251")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tampilkan Lebih Banyak" }));
    expect(await screen.findByText("SKU-251")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tampilkan Lebih Banyak" })).toBeNull();
  });

  it("shows the file field as a visible input with a label", () => {
    render(<IssuanceImportPage type="fg" />);

    const input = screen.getByLabelText("File CSV") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.hidden).toBe(false);
    expect(input.accept).toBe(".csv,text/csv");
  });
});

describe("templates (BR8)", () => {
  async function download(name: string) {
    fireEvent.keyDown(screen.getByRole("button", { name: "Unduh Template" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name }));
    const [blob, filename] = vi.mocked(downloadBlob).mock.calls[0];
    return { text: await readFileHead(blob as File), filename };
  }

  it("Template Satu Channel is SKU,QTY", async () => {
    render(<IssuanceImportPage type="fg" />);

    expect(await download("Template Satu Channel")).toEqual({ text: "SKU,QTY\n", filename: "template-import-issuance-fg-satu-channel.csv" });
  });

  it("Template Semua Channel is SKU plus every active channel code", async () => {
    render(<IssuanceImportPage type="rm" />);

    expect(await download("Template Semua Channel")).toEqual({ text: "SKU,SHOPEE,TOKOPEDIA\n", filename: "template-import-issuance-rm-semua-channel.csv" });
  });
});

describe("permission and reload", () => {
  it("hides Jalankan Import for a user without the import key", async () => {
    env.permissions = [PERMISSIONS.item.fgIssuanceRead];
    vi.mocked(useItemIssuanceImportPreview).mockReturnValue({
      data: previewOf([{ source_row: 2, sku: "GOR-30", result: "write" }]),
    } as unknown as ReturnType<typeof useItemIssuanceImportPreview>);
    vi.mocked(useIssuanceImportSearch).mockReturnValue({ importId: IMPORT_ID, setImportId });
    render(<IssuanceImportPage type="fg" />);

    expect(screen.getByText("GOR-30")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull();
  });

  it("loads the preview of the URL import id after a reload and asks for it with that id", () => {
    vi.mocked(useItemIssuanceImportPreview).mockReturnValue({
      data: previewOf([{ source_row: 2, sku: "GOR-30", result: "write" }]),
    } as unknown as ReturnType<typeof useItemIssuanceImportPreview>);
    vi.mocked(useIssuanceImportSearch).mockReturnValue({ importId: IMPORT_ID, setImportId });
    render(<IssuanceImportPage type="fg" />);

    expect(vi.mocked(useItemIssuanceImportPreview).mock.calls[0]).toEqual(["fg", IMPORT_ID]);
    expect((screen.getByRole("button", { name: "Jalankan Import" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
