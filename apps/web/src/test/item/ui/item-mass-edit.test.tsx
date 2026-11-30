// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { ItemMassEditSheet } from "@/features/item/components/item-mass-edit-sheet";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useActionFgItem, useActionFgItemReport, useActionFgPlanPurchase, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { validateItemListSearch } from "@/features/item/item-search";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, READABLE_SUPPLIERS, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

// T14 (plan 1a, N10): one mass-edit side panel serves Ubah Status and Ubah Others (DS-F04, DS-O02, DS-O05).
const SECOND_ID = "00000000-0000-4000-8000-000000000202";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
  // The panel guard reads the router blocker; no navigation is blocked in these tests.
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/fg/use.fg", () => ({
  useFgItems: vi.fn(),
  useFgTrashTotal: vi.fn(),
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
  useActionFgPlanPurchase: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({
  useUnitSelector: vi.fn(),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: vi.fn(),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: vi.fn(),
}));

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 2 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: { ids: string[]; is_others: boolean }) => ({ count: 2 }))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({ count: 1 }))),
};
const report = { exportCsv: vi.fn(async (_body: unknown) => undefined), printPdf: vi.fn(), isPending: false };
const planPurchase = {
  bulkPlanPurchase: mutationStub(vi.fn(async (_body: { ids: string[]; plan_purchase: boolean }) => ({ count: 2 }))),
};

const ROW_ACTIVE = itemRow({ id: GOR_ID, sku: "GOR-30", status: "ACTIVE", is_others: false });
const ROW_DISCONTINUE = itemRow({
  id: SECOND_ID, sku: "GOR-50", name: "GORGEOUS TUBEROSE 50ML", status: "DISCONTINUE", is_others: true,
});

function setRows(rows: ReturnType<typeof itemRow>[]) {
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf(rows)) as unknown as ReturnType<typeof useFgItems>);
}

function selectRows(count: number) {
  // Query the row boxes again for each click: a selection re-renders the table and replaces the nodes.
  for (let index = 0; index < count; index += 1) {
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[index]);
  }
}

function openRowMenu(sku: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih aksi untuk ${sku}` }), { button: 0, ctrlKey: false });
}

async function chooseOption(dialog: HTMLElement, combobox: string, option: string) {
  fireEvent.click(within(dialog).getByRole("combobox", { name: combobox }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

function simpanOf(dialog: HTMLElement) {
  return within(dialog).getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
}

/** Opens the Aksi menu of the selection and clicks one bulk action (BR4). */
async function chooseSelectionAction(name: string) {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole("menuitem", { name }));
}

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal("ResizeObserver", class {
    observe() { /* no layout in jsdom */ }
    unobserve() { /* no layout in jsdom */ }
    disconnect() { /* no layout in jsdom */ }
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {};
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete];
  setRows([ROW_ACTIVE, ROW_DISCONTINUE]);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionFgItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: [], total: 0, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: [] } as unknown as ReturnType<typeof useSizeSelector>,
  );
  vi.mocked(useActionFgPlanPurchase).mockReturnValue(planPurchase as unknown as ReturnType<typeof useActionFgPlanPurchase>);
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: READABLE_SUPPLIERS,
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
});

afterEach(cleanup);

describe("DS-O02 mass edit, Ubah Status (AC8)", () => {
  it("opens a side panel with Pertahankan Nilai first and preselected for mixed statuses", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });
    const combobox = within(dialog).getByRole("combobox", { name: "Status baru" });

    expect(combobox.textContent).toBe("Pertahankan Nilai");
    fireEvent.click(combobox);
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      "Pertahankan Nilai", "Active", "New Launching", "Discontinue",
    ]);
  });

  it("shows the affected count of the selected rows and keeps Simpan disabled until a value changes", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });

    expect(within(dialog).getByText("Perubahan berlaku untuk 2 item.")).toBeTruthy();
    expect(simpanOf(dialog).disabled).toBe(true);
  });

  it("enables Simpan after a different status and sends it for every selected id", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });
    await chooseOption(dialog, "Status baru", "Discontinue");
    expect(simpanOf(dialog).disabled).toBe(false);
    fireEvent.click(simpanOf(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Status" })).toBeNull());
    const [[body]] = vi.mocked(actions.bulkStatus.mutateAsync).mock.calls;
    expect([...body.ids].sort()).toEqual([GOR_ID, SECOND_ID].sort());
    expect(body.status).toBe("DISCONTINUE");
  });

  it("clears the row selection after a successful change, so no hidden row stays selected (DS list-and-table)", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);
    expect(screen.getByText("2 terpilih")).toBeTruthy();

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });
    await chooseOption(dialog, "Status baru", "Discontinue");
    fireEvent.click(simpanOf(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Status" })).toBeNull());
    expect(screen.queryByText("2 terpilih")).toBeNull();
    const rowBoxes = screen.queryAllByRole("checkbox", { name: "Select row" });
    expect(rowBoxes.length).toBeGreaterThan(0);
    expect(rowBoxes.every((box) => box.getAttribute("aria-checked") !== "true")).toBe(true);
  });

  it("preselects the shared status when every selected row has the same status", async () => {
    setRows([ROW_ACTIVE, itemRow({ id: SECOND_ID, sku: "GOR-50", status: "ACTIVE" })]);
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });

    expect(within(dialog).getByRole("combobox", { name: "Status baru" }).textContent).toBe("Active");
    expect(simpanOf(dialog).disabled).toBe(true);
  });

  it("opens the same panel from the row menu with one id and the row status preselected", async () => {
    render(<ItemListPage type="fg" />);

    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Status" }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });

    expect(within(dialog).getByText("Perubahan berlaku untuk 1 item.")).toBeTruthy();
    expect(within(dialog).getByRole("combobox", { name: "Status baru" }).textContent).toBe("Active");
  });

  it("stays open and sends nothing more when the change fails", async () => {
    vi.mocked(actions.bulkStatus.mutateAsync).mockRejectedValueOnce(new Error("Gagal mengubah status item"));
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });
    await chooseOption(dialog, "Status baru", "Discontinue");
    fireEvent.click(simpanOf(dialog));

    await waitFor(() => expect(actions.bulkStatus.mutateAsync).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("dialog", { name: "Ubah Status" })).toBeTruthy();
    expect(screen.getByText("2 terpilih")).toBeTruthy();
  });
});

describe("DS-O02 mass edit, Ubah Others (AC24)", () => {
  it("opens the side panel with Pertahankan Nilai preselected for mixed Others values", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Others");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Others" });

    expect(within(dialog).getByRole("combobox", { name: "Others" }).textContent).toBe("Pertahankan Nilai");
    expect(simpanOf(dialog).disabled).toBe(true);
  });

  it("sends the chosen Others value for every selected id", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Others");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Others" });
    await chooseOption(dialog, "Others", "Aktif");
    fireEvent.click(simpanOf(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Others" })).toBeNull());
    const [[body]] = vi.mocked(actions.bulkOthers.mutateAsync).mock.calls;
    expect([...body.ids].sort()).toEqual([GOR_ID, SECOND_ID].sort());
    expect(body.is_others).toBe(true);
    expect(screen.queryByText("2 terpilih")).toBeNull();
  });

  it("no longer shows the two direct Others buttons", () => {
    render(<ItemListPage type="fg" />);
    selectRows(1);

    expect(screen.queryByRole("button", { name: "Tandai Others" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Batal Others" })).toBeNull();
  });
});

describe("BR10 the mass edit form shows no browser message (DS-N02)", () => {
  it("sets noValidate on the form of the Ubah Status panel", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Ubah Status");
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });

    expect((dialog.querySelector("form") as HTMLFormElement).noValidate).toBe(true);
  });
});

describe("DS-O05 unsaved changes in the side panel", () => {
  it("asks Buang perubahan? before a changed panel closes, and closes at once when nothing changed", async () => {
    render(<ItemListPage type="fg" />);
    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Status" }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });
    await chooseOption(dialog, "Status baru", "Discontinue");

    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    const question = await screen.findByRole("dialog", { name: "Buang perubahan?" });
    expect(within(question).getByRole("button", { name: "Buang" })).toBeTruthy();
    expect(within(question).getByRole("button", { name: "Batal" })).toBeTruthy();

    fireEvent.click(within(question).getByRole("button", { name: "Buang" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Status" })).toBeNull());
    expect(actions.bulkStatus.mutateAsync).not.toHaveBeenCalled();
  });

  it("closes without a question when nothing changed", async () => {
    render(<ItemListPage type="fg" />);
    openRowMenu("GOR-30");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Status" }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah Status" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Status" })).toBeNull());
    expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
  });
});

describe("DS-O03 max 500 items per change", () => {
  it("shows why the change is unavailable above 500 items and keeps Simpan disabled", async () => {
    const ids = Array.from({ length: 501 }, (_unused, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    const onApply = vi.fn(async () => undefined);
    render(
      <ItemMassEditSheet
        target={{ kind: "status", ids, current: "ACTIVE" }}
        isPending={false}
        onClose={() => undefined}
        onApply={onApply}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Ubah Status" });
    await chooseOption(dialog, "Status baru", "Discontinue");

    expect(within(dialog).getByRole("alert").textContent).toContain("Maksimal 500 item per perubahan");
    expect(simpanOf(dialog).disabled).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
  });
});

const REFUSED_TEXT = "Rencanakan Pembelian tidak bisa dimatikan. Produk ini masih punya supplier: GOR-30, GOR-50. Hapus suppliernya dulu.";

describe("FG bulk Rencanakan Pembelian (BR10, AC18, AC19)", () => {
  it("offers the Rencanakan Pembelian action beside Ubah Others for an editor of FG items", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(1);

    fireEvent.pointerDown(screen.getByRole("button", { name: "Aksi" }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole("menuitem", { name: "Ubah Others" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Rencanakan Pembelian" })).toBeTruthy();
  });

  it("hides the Aksi menu, and so the Rencanakan Pembelian action, without item:fg:write", () => {
    state.permissions = [PERMISSIONS.item.fgRead];
    render(<ItemListPage type="fg" />);
    selectRows(1);

    expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
    expect(screen.getByRole("button", { name: "CSV (1) baris terpilih" })).toBeTruthy();
  });

  it("opens the panel with Pertahankan Nilai first and preselected for mixed values", async () => {
    setRows([ROW_ACTIVE, { ...ROW_DISCONTINUE, plan_purchase: true }]);
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Rencanakan Pembelian");
    const dialog = await screen.findByRole("dialog", { name: "Rencanakan Pembelian" });
    expect(within(dialog).getByRole("combobox", { name: "Rencanakan Pembelian" }).textContent).toContain("Pertahankan Nilai");

    fireEvent.click(within(dialog).getByRole("combobox", { name: "Rencanakan Pembelian" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Pertahankan Nilai", "Ya", "Tidak"]);
  });

  it("sends the chosen setting for the selected ids in one bulk request", async () => {
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Rencanakan Pembelian");
    const dialog = await screen.findByRole("dialog", { name: "Rencanakan Pembelian" });
    await chooseOption(dialog, "Rencanakan Pembelian", "Ya");
    fireEvent.click(simpanOf(dialog));

    await waitFor(() => expect(planPurchase.bulkPlanPurchase.mutateAsync).toHaveBeenCalledWith({
      ids: expect.arrayContaining([GOR_ID, SECOND_ID]),
      plan_purchase: true,
    }));
  });

  it("keeps the panel open and lists the SKUs of a refused batch (BR10, AC19)", async () => {
    // Both rows are on, so the choice Tidak is a change that the batch refuses.
    setRows([{ ...ROW_ACTIVE, plan_purchase: true }, { ...ROW_DISCONTINUE, plan_purchase: true }]);
    vi.mocked(planPurchase.bulkPlanPurchase.mutateAsync).mockRejectedValueOnce(new ApiClientError(409, "Conflict", {
      success: false,
      code: "ITEM_HAS_SUPPLIERS",
      message: "Hapus supplier dulu.",
      details: { skus: ["GOR-30", "GOR-50"] },
    }));
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Rencanakan Pembelian");
    const dialog = await screen.findByRole("dialog", { name: "Rencanakan Pembelian" });
    await chooseOption(dialog, "Rencanakan Pembelian", "Tidak");
    fireEvent.click(simpanOf(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(REFUSED_TEXT);
    expect(screen.getByRole("dialog", { name: "Rencanakan Pembelian" })).toBeTruthy();
  });

  it("keeps the panel open and names the blocking SKU and its recipes for a refused batch by recipe (BR30, AC58)", async () => {
    setRows([{ ...ROW_ACTIVE, plan_purchase: true }, { ...ROW_DISCONTINUE, plan_purchase: true }]);
    vi.mocked(planPurchase.bulkPlanPurchase.mutateAsync).mockRejectedValueOnce(new ApiClientError(409, "Conflict", {
      success: false,
      code: "COMPONENT_USED_IN_RECIPE",
      message: "Dipakai di resep.",
      details: { used_in: [{ sku: "KEM-GIF", recipes: ["GS15-B", "GS15-B5", "GS15-P"], recipes_total: 5 }] },
    }));
    render(<ItemListPage type="fg" />);
    selectRows(2);

    await chooseSelectionAction("Rencanakan Pembelian");
    const dialog = await screen.findByRole("dialog", { name: "Rencanakan Pembelian" });
    await chooseOption(dialog, "Rencanakan Pembelian", "Tidak");
    fireEvent.click(simpanOf(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Rencanakan Pembelian tidak bisa dimatikan. KEM-GIF dipakai di resep GS15-B, GS15-B5, GS15-P, dan 2 lainnya. Keluarkan bahan itu dari resep dulu.",
    );
    expect(screen.getByRole("dialog", { name: "Rencanakan Pembelian" })).toBeTruthy();
  });
});
