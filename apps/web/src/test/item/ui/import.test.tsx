// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemImportPreviewResponseSchema, ItemImportStatusSchema } from "@erp/shared/item/import/import.schema";
import { ImportPreviewSection } from "@/features/item/import/components/import-preview-section";
import { ItemImportPage } from "@/features/item/import/components/item-import-page";
import { useActionItemImport, useItemImportPreview, useItemImportStatus } from "@/features/item/import/use.import";
import { useItemImportSearch } from "@/features/item/import/use.import-search";
import { PERMISSIONS } from "@/shared/permissions";
import { mutationStub } from "../fixtures";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/import/use.import", () => ({
  useActionItemImport: vi.fn(),
  useItemImportPreview: vi.fn(),
  useItemImportStatus: vi.fn(),
}));
vi.mock("@/features/item/import/use.import-search", () => ({
  useItemImportSearch: vi.fn(),
}));

const IMPORT_ID = "11111111-1111-4111-8111-111111111111";

const preview = {
  previewMutate: vi.fn(),
  executeMutate: vi.fn(),
};

type RowSpec = { row: number; sku: string; result: "create" | "update" | "restore" | "error"; errors?: string[] };

/** A preview built through the shared response schema, so the fake matches the wire shape. */
function previewOf(rows: RowSpec[]) {
  const count = (result: RowSpec["result"]) => rows.filter((item) => item.result === result).length;
  return ItemImportPreviewResponseSchema.parse({
    import_id: IMPORT_ID,
    total: rows.length,
    create: count("create"),
    update: count("update"),
    restore: count("restore"),
    invalid: count("error"),
    rows: rows.map((item) => ({ row: item.row, sku: item.sku, result: item.result, errors: item.errors ?? [] })),
  });
}

function statusOf(overrides: Partial<{ state: "queued" | "running" | "completed" | "failed"; total: number; processed: number; created: number; updated: number; restored: number; failed: number }>) {
  return ItemImportStatusSchema.parse({
    import_id: IMPORT_ID,
    state: "running",
    total: 5,
    processed: 3,
    created: 2,
    updated: 1,
    restored: 0,
    failed: 0,
    errors: [],
    failed_reason: null,
    ...overrides,
  });
}

function rowOf(sku: string) {
  return screen.getByText(sku).closest("tr") as HTMLElement;
}

function upload() {
  const file = new File(["SKU\nFO-NEW\n"], "rm.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });
  return file;
}

function renderRmImport() {
  return render(<ItemImportPage type="rm" />);
}

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite];
  vi.mocked(useActionItemImport).mockReturnValue({
    preview: mutationStub(preview.previewMutate),
    execute: mutationStub(preview.executeMutate),
  } as unknown as ReturnType<typeof useActionItemImport>);
  // The status query stays idle until an import id is set (skipToken in the real query).
  vi.mocked(useItemImportStatus).mockImplementation((_type, importId) => ({
    data: importId ? statusOf({}) : undefined,
  }) as unknown as ReturnType<typeof useItemImportStatus>);
  // No import id in the URL and no preview loaded by default.
  vi.mocked(useItemImportSearch).mockReturnValue({ importId: "", setImportId: vi.fn() });
  vi.mocked(useItemImportPreview).mockReturnValue({ data: undefined } as unknown as ReturnType<typeof useItemImportPreview>);
});

afterEach(cleanup);

describe("AC12 preview results of an RM import (BR10)", () => {
  it("shows baru, update, and the row error of each row after upload", async () => {
    const file = new File(["SKU\nFO-NEW\n"], "rm.csv", { type: "text/csv" });
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
      { row: 3, sku: "FO-AAA", result: "update" },
      { row: 4, sku: "GOR-30", result: "error", errors: ["SKU milik item Finish Good"] },
    ]));
    renderRmImport();

    fireEvent.change(screen.getByLabelText("File CSV"), { target: { files: [file] } });

    expect(await screen.findByText("FO-NEW")).toBeTruthy();
    expect(preview.previewMutate.mock.calls).toEqual([[file]]);
    expect(within(rowOf("FO-NEW")).getByText("baru")).toBeTruthy();
    expect(within(rowOf("FO-AAA")).getByText("update")).toBeTruthy();
    expect(within(rowOf("GOR-30")).getByText("SKU milik item Finish Good")).toBeTruthy();
  });

  it("executes the import in update mode by default, with the import id", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
      { row: 3, sku: "FO-AAA", result: "update" },
      { row: 4, sku: "GOR-30", result: "error", errors: ["SKU milik item Finish Good"] },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    expect(preview.executeMutate.mock.calls).toEqual([[{ importId: IMPORT_ID, mode: "update" }]]);
  });
});

describe("AC13 restore of a trashed SKU (BR10)", () => {
  it("shows pulihkan for a row that restores a trashed item", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-OLD", result: "restore" },
    ]));
    renderRmImport();
    upload();

    expect(await screen.findByText("FO-OLD")).toBeTruthy();
    expect(within(rowOf("FO-OLD")).getByText("pulihkan")).toBeTruthy();
  });
});

describe("AC25 import mode Skip (BR23)", () => {
  it("sends mode skip and shows dilewati for live and trashed SKUs", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-AAA", result: "update" },
      { row: 3, sku: "FO-OLD", result: "restore" },
      { row: 4, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-AAA");

    fireEvent.click(screen.getByRole("combobox", { name: "Mode Import" }));
    fireEvent.click(screen.getByRole("option", { name: "Lewati" }));

    expect(within(rowOf("FO-AAA")).getByText("dilewati")).toBeTruthy();
    expect(within(rowOf("FO-OLD")).getByText("dilewati")).toBeTruthy();
    expect(within(rowOf("FO-NEW")).getByText("baru")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    expect(preview.executeMutate.mock.calls).toEqual([[{ importId: IMPORT_ID, mode: "skip" }]]);
  });
});

describe("AC26 duplicate SKU rows (BR24)", () => {
  it("shows a row error on both rows that hold the duplicated SKU", async () => {
    const duplicate = "Baris FO-X dipakai lebih dari satu kali di file";
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-X", result: "error", errors: [duplicate] },
      { row: 3, sku: "FO-NEW", result: "create" },
      { row: 5, sku: "FO-X", result: "error", errors: [duplicate] },
    ]));
    renderRmImport();
    upload();
    await screen.findAllByText("FO-X");

    const duplicateRows = screen.getAllByText("FO-X").map((cell) => cell.closest("tr") as HTMLElement);
    expect(duplicateRows).toHaveLength(2);
    for (const row of duplicateRows) {
      expect(within(row).getByText(duplicate)).toBeTruthy();
    }
    expect(within(rowOf("FO-NEW")).getByText("baru")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(false);
  });

  it("disables Jalankan Import when no row is valid", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-X", result: "error", errors: ["SKU kosong"] },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-X");

    expect(screen.getByRole("button", { name: "Jalankan Import" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("progress counts (Progress row of ui.md)", () => {
  it("shows processed, created, updated, restored, and failed from the status", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    const processed = await screen.findByText("Diproses");
    expect(processed.nextElementSibling?.textContent).toBe("3 dari 5");
    expect(screen.getByText("Dibuat").nextElementSibling?.textContent).toBe("2");
    expect(screen.getByText("Diperbarui").nextElementSibling?.textContent).toBe("1");
    expect(screen.getByText("Dipulihkan").nextElementSibling?.textContent).toBe("0");
    expect(screen.getByText("Gagal").nextElementSibling?.textContent).toBe("0");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("60");
  });
});

describe("import_id in the URL keeps the preview across a reload (ui.md → Preview table)", () => {
  it("loads the preview of the import id in the URL with the GET preview query", async () => {
    vi.mocked(useItemImportSearch).mockReturnValue({ importId: IMPORT_ID, setImportId: vi.fn() });
    vi.mocked(useItemImportPreview).mockReturnValue({
      data: previewOf([{ row: 2, sku: "FO-NEW", result: "create" }]),
    } as unknown as ReturnType<typeof useItemImportPreview>);
    renderRmImport();

    expect(await screen.findByText("FO-NEW")).toBeTruthy();
    expect(within(rowOf("FO-NEW")).getByText("baru")).toBeTruthy();
    expect(vi.mocked(useItemImportPreview).mock.calls).toContainEqual(["rm", IMPORT_ID]);
    expect(preview.previewMutate.mock.calls).toEqual([]);
  });

  it("writes the import id into the URL after an upload", async () => {
    const setImportId = vi.fn();
    vi.mocked(useItemImportSearch).mockReturnValue({ importId: "", setImportId });
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();

    expect(await screen.findByText("FO-NEW")).toBeTruthy();
    expect(setImportId.mock.calls).toEqual([[IMPORT_ID]]);
  });
});

describe("permission gate of the execute action (ui.md, write)", () => {
  it("hides Jalankan Import for a user with item:rm:read only", async () => {
    state.permissions = [PERMISSIONS.item.rmRead];
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    expect(screen.queryByRole("button", { name: "Jalankan Import" })).toBeNull();
  });
});

describe("T17 import page wording, layout, and load failures (ui.md → Import page)", () => {
  it("shows the file field as a visible labelled input of the shared Input primitive (FU01)", () => {
    renderRmImport();

    const input = screen.getByLabelText("File CSV") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.hidden).toBe(false);
    expect(input.accept).toBe(".csv,text/csv");
    expect(input.getAttribute("data-slot")).toBe("input");
    expect(screen.queryByRole("button", { name: "Pilih File" })).toBeNull();
  });

  it("renders the preview in a DataTable with one body row per file row", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
      { row: 3, sku: "FO-AAA", result: "update" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    const skuCells = document.querySelectorAll("td[data-column-id='sku']");
    expect(Array.from(skuCells).map((cell) => cell.textContent)).toEqual(["FO-NEW", "FO-AAA"]);
  });

  it("keeps the row element of a file row when the rows around it change (FT08)", () => {
    const first = previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
      { row: 3, sku: "FO-AAA", result: "update" },
    ]);
    const second = previewOf([{ row: 3, sku: "FO-AAA", result: "update" }]);
    const view = render(<ImportPreviewSection rows={first.rows} mode="update" />);
    const before = rowOf("FO-AAA");

    view.rerender(<ImportPreviewSection rows={second.rows} mode="update" />);

    expect(rowOf("FO-AAA")).toBe(before);
  });

  it("offers the modes Perbarui (default) and Lewati under the label Mode Import", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    const mode = screen.getByRole("combobox", { name: "Mode Import" });
    expect(mode.textContent).toContain("Perbarui");
    fireEvent.click(mode);

    expect(screen.getByRole("option", { name: "Perbarui" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Lewati" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Update" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Skip" })).toBeNull();
  });

  it("right-aligns the row number header and cells", async () => {
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    // The DataTable owns the th; the header text span carries the right alignment.
    expect(within(screen.getByRole("columnheader", { name: "Baris" })).getByText("Baris").className).toContain("text-right");
    expect(within(rowOf("FO-NEW")).getAllByRole("cell")[0].className).toContain("text-right");
  });

  it("shows a load-failed Alert with Muat Ulang when the preview reload fails", () => {
    const refetch = vi.fn();
    vi.mocked(useItemImportSearch).mockReturnValue({ importId: IMPORT_ID, setImportId: vi.fn() });
    vi.mocked(useItemImportPreview).mockReturnValue({
      data: undefined, isError: true, refetch,
    } as unknown as ReturnType<typeof useItemImportPreview>);
    renderRmImport();

    expect(screen.getByRole("alert").textContent).toContain("Pratinjau tidak dapat dimuat");
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("shows a load-failed Alert with Muat Ulang when the status poll fails", async () => {
    const refetch = vi.fn();
    preview.previewMutate.mockResolvedValueOnce(previewOf([
      { row: 2, sku: "FO-NEW", result: "create" },
    ]));
    vi.mocked(useItemImportStatus).mockImplementation((_type, importId) => ({
      data: undefined, isError: importId !== "", refetch,
    }) as unknown as ReturnType<typeof useItemImportStatus>);
    renderRmImport();
    upload();
    await screen.findByText("FO-NEW");

    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    expect(await screen.findByText("Status import tidak dapat dimuat")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
