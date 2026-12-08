// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { unitOptionsFor } from "@erp/shared/lib/unit-ratio";
import type { ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { FgBuilderForm } from "@/features/item/fg/builder/components/fg-builder-form";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useFgBuilderRecipe, useFormFgItem } from "@/features/item/fg/use.fg";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, itemRow, mutationStub, queryStub } from "../../fixtures";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  refetchRecipe: vi.fn(),
  permissions: [] as string[],
  // The stored recipe that `useFgBuilderRecipe` returns for an edit, or an error.
  recipe: undefined as unknown,
  recipeError: false,
}));

vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../../fixtures")).itemUnitConversionFieldStub);
vi.mock("@/features/forecast/settings/use.settings", async () => (await import("../../fixtures")).forecastSettingsStub);
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/fg/use.fg", () => ({ useFormFgItem: vi.fn(), useFgBuilderRecipe: vi.fn() }));
vi.mock("@/features/item/category/use-item-categories", () => ({ useItemCategories: vi.fn() }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: vi.fn() }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: vi.fn() }));

const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }, { id: 2, slug: "box", name: "BOX" }];
const UNIT_IN_RECIPE_LINE_MESSAGE = "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu.";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite];
  state.recipe = undefined;
  state.recipeError = false;
  state.create.mockResolvedValue(itemRow({ sku: "NEW-FG-1", version: 1 }));
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.create),
    update: mutationStub(state.update),
    reload: vi.fn(),
    refreshAfterSave: async () => true,
  } as unknown as ReturnType<typeof useFormFgItem>);
  // The hook reads nothing for a create (no id) or without the key, as the real hook does.
  vi.mocked(useFgBuilderRecipe).mockImplementation((id, enabled) => (
    (enabled && id !== undefined
      ? { data: state.recipe, isError: state.recipeError, refetch: state.refetchRecipe }
      : { data: undefined, isError: false, refetch: state.refetchRecipe }) as unknown as ReturnType<typeof useFgBuilderRecipe>
  ));
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: [{ value: "30", label: "30 ml" }] } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(() => {
  cleanup();
});

function currentStep() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return list.querySelector('[aria-current="step"]')?.textContent?.replace(/^\d+/, "");
}

async function goNext(stepName: string) {
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await waitFor(() => expect(currentStep()).toBe(stepName));
}

/** An edit of the item, opened on Identitas and moved to Tinjau, where Simpan is. */
async function openTinjauOfEdit() {
  const onClose = vi.fn();
  render(<FgBuilderForm item={itemRow({ id: GOR_ID, version: 3 })} onClose={onClose} onSavedRefreshFailed={vi.fn()} />);
  await goNext("Detail");
  await goNext("Pembelian");
  fireEvent.click(screen.getByRole("button", { name: "Tinjau" }));
  await screen.findByRole("region", { name: "Tinjau" });
  return onClose;
}

describe("FG Builder 409 UNIT_IN_RECIPE_LINE (BR47, AC105, AC106)", () => {
  it("shows the server message, moves to the step with Konversi, and keeps the panel open", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, UNIT_IN_RECIPE_LINE_MESSAGE, {
      code: "UNIT_IN_RECIPE_LINE",
      details: { units: [{ unit_id: 4, name: "PCS KTP", recipes: ["KTP-GOR"], recipes_total: 1 }] },
    }));
    const onClose = await openTinjauOfEdit();

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(UNIT_IN_RECIPE_LINE_MESSAGE);
    // The field "Konversi" sits on Identitas; Tinjau is gone.
    expect(currentStep()).toBe("Identitas");
    expect(screen.getByText("Konversi")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Tinjau" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps the generic failed-save text and the step for another 409 code", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Konflik lain", { code: "SOMETHING_ELSE" }));
    await openTinjauOfEdit();

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Item belum tersimpan. Periksa isian lalu coba lagi.")).toBeTruthy();
    expect(currentStep()).toBe("Tinjau");
    expect(screen.queryByText("Konflik lain")).toBeNull();
  });
});

describe("FG Builder 403 of the save (AB17, AB24, FS06)", () => {
  it("shows one fixed text for the denied save, keeps the step, and does not blame the fields", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(403, "Forbidden: internal detail", { code: "FORBIDDEN" }));
    const onClose = await openTinjauOfEdit();

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Anda tidak punya izin menyimpan resep atau bahan baru.")).toBeTruthy();
    expect(screen.queryByText("Item belum tersimpan. Periksa isian lalu coba lagi.")).toBeNull();
    expect(screen.queryByText("Forbidden: internal detail")).toBeNull();
    expect(currentStep()).toBe("Tinjau");
    expect(onClose).not.toHaveBeenCalled();
  });
});

// ─── F2: the step "Resep" (BR27, BR49–BR55) ─────────────────────────────────────────────────────────────────────────
const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FO_ID = guid(4);
const KA_ID = guid(7);
const RECIPE_KEYS = [PERMISSIONS.production.recipeRead, PERMISSIONS.production.recipeWrite];
const KG = { id: 1, name: "KG" };
// Fixture of AC114: conversion "Absorb 0.6MM" (base KG). The options come from the shared helper, as the server builds them (L275).
const ABSORB_OPTIONS = unitOptionsFor(KG, {
  base_unit: KG,
  levels: [
    { parent_unit: KG, parent_quantity: 5000, child_unit: { id: 2, name: "PACK" }, child_quantity: 150 },
    { parent_unit: { id: 2, name: "PACK" }, parent_quantity: 1, child_unit: { id: 3, name: "LEMBAR" }, child_quantity: 100 },
    { parent_unit: { id: 3, name: "LEMBAR" }, parent_quantity: 1, child_unit: { id: 4, name: "PCS KTP" }, child_quantity: 232 },
  ],
});
const LINE_FO = {
  id: 41, component_item_id: FO_ID, component_sku: "FO-ALK", component_name: "FRAGRANCE OIL ALK", component_unit: "ML",
  component_type: "RM" as const, quantity: 10.85, use_size_calc: false, valid: true, invalid_reason: null,
};
const LINE_KA = {
  id: 42, component_item_id: KA_ID, component_sku: "KA-0.6MM", component_name: "KERTAS ABSORB 0.6MM", component_unit: "KG",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
  unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437", unit_options: ABSORB_OPTIONS,
};

function storedRecipe(overrides: Partial<ResponseProductionRecipeDTO> = {}): ResponseProductionRecipeDTO {
  return {
    item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE", description: "Parfum",
    line_count: 2, lines: [LINE_FO, LINE_KA], updated_by: "Mikael", updated_at: new Date("2026-11-20T03:00:00.000Z"), version: 3,
    ...overrides,
  };
}

function stepNames() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return Array.from(list.querySelectorAll("li")).map((entry) => entry.textContent?.replace(/^\d+/, ""));
}

// A required field's label carries the mark "*" (DS-O01), so the match is on the label text, not the exact name.
function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
}

function pickOption(comboboxName: string, optionName: string) {
  fireEvent.click(screen.getByRole("combobox", { name: comboboxName }));
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

/** Clicks the step button (Lanjut, or Tinjau on Pembelian) until the panel shows the named step. */
async function goToStep(stepName: string) {
  for (let guard = 0; guard < 6 && currentStep() !== stepName; guard += 1) {
    const before = currentStep();
    const next = screen.queryByRole("button", { name: "Lanjut" }) ?? screen.getByRole("button", { name: "Tinjau" });
    fireEvent.click(next);
    await waitFor(() => expect(currentStep()).not.toBe(before));
  }
  expect(currentStep()).toBe(stepName);
}

/** An edit of GOR-30 with the given stored recipe (undefined: not loaded). */
function renderEditWithRecipe(recipe: ResponseProductionRecipeDTO | undefined, keys: string[] = RECIPE_KEYS, overrides: Parameters<typeof itemRow>[0] = {}) {
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, ...keys];
  state.recipe = recipe;
  const onClose = vi.fn();
  render(<FgBuilderForm item={itemRow({ id: GOR_ID, version: 3, ...overrides })} onClose={onClose} onSavedRefreshFailed={vi.fn()} />);
  return onClose;
}

function renderCreate(keys: string[] = RECIPE_KEYS) {
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, ...keys];
  const onClose = vi.fn();
  render(<FgBuilderForm item={null} onClose={onClose} onSavedRefreshFailed={vi.fn()} />);
  return onClose;
}

/** A create of NEW-FG-1 on the step "Resep": Identitas and Detail filled with existing choices. */
async function createUntilResep() {
  renderCreate([...RECIPE_KEYS, PERMISSIONS.item.rmWrite]);
  typeInto("SKU", "NEW-FG-1");
  typeInto("Nama", "FG BARU");
  pickOption("Kategori", "Parfum");
  pickOption("Satuan", "PCS");
  await goToStep("Detail");
  pickOption("Ukuran", "30 ml");
  fireEvent.click(screen.getByRole("combobox", { name: /^Gender/ }));
  fireEvent.click(await screen.findByRole("option", { name: "Wanita" }));
  await goToStep("Resep");
}

function addNewRmRow() {
  fireEvent.click(screen.getByRole("button", { name: "Tambah Bahan Baru" }));
  typeInto("SKU bahan baru", "BTL-NEW");
  typeInto("Nama bahan baru", "BOTOL BARU");
  pickOption("Kategori", "Botol");
  pickOption("Satuan", "PCS");
  typeInto("Kuantitas bahan", "1");
}

async function goTinjauAndSave() {
  await goToStep("Tinjau");
  fireEvent.click(screen.getByRole("button", { name: /^(Tambah|Simpan)$/ }));
}

describe("the stepper per key (BR49, AC108)", () => {
  it("shows Identitas, Detail, Resep, Pembelian, Tinjau with production:recipe:write", () => {
    renderCreate();

    expect(stepNames()).toEqual(["Identitas", "Detail", "Resep", "Pembelian", "Tinjau"]);
  });

  it("shows the four steps of today without the key, and the next step after Detail is Pembelian", async () => {
    renderEditWithRecipe(undefined, []);

    expect(stepNames()).toEqual(["Identitas", "Detail", "Pembelian", "Tinjau"]);
    await goToStep("Pembelian");
  });
});

describe("step Resep of an edit (N5, BR50, AC45)", () => {
  it("loads the stored lines with their labels and unit (BR50)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");

    expect((screen.getByLabelText("Keterangan") as HTMLTextAreaElement).value).toBe("Parfum");
    expect(screen.getByText("Bahan (2)")).toBeTruthy();
    expect(screen.getByText("FO-ALK — FRAGRANCE OIL ALK")).toBeTruthy();
    expect(screen.getByText("= 0,001437 KG")).toBeTruthy();
  });

  it("sends the full recipe after the editor changes a quantity, with the loaded version (AC45)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");
    fireEvent.change(screen.getAllByLabelText("Kuantitas bahan")[0] as HTMLElement, { target: { value: "11" } });

    await goTinjauAndSave();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    const { id, body } = state.update.mock.calls[0][0];
    expect(id).toBe(GOR_ID);
    expect(body.version).toBe(3);
    expect(body.recipe).toStrictEqual({
      description: "Parfum",
      items: [
        { component_item_id: FO_ID, quantity: 11, unit_id: null, use_size_calc: false },
        { component_item_id: KA_ID, quantity: 1, unit_id: 4, use_size_calc: false },
      ],
    });
  });

  it("sends no recipe when the editor leaves the step unchanged, and Tinjau says so (AC45, AC118)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Tinjau");

    expect(screen.getByText("Resep tidak diubah")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0][0].body).not.toHaveProperty("recipe");
  });

  it("sends both lines of one component after a change (AC71, BR35)", async () => {
    renderEditWithRecipe(storedRecipe({
      lines: [LINE_FO, { ...LINE_FO, quantity: 0.7, use_size_calc: true }],
    }));
    await goToStep("Resep");
    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum baru" } });

    await goTinjauAndSave();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0][0].body.recipe).toStrictEqual({
      description: "Parfum baru",
      items: [
        { component_item_id: FO_ID, quantity: 10.85, unit_id: null, use_size_calc: false },
        { component_item_id: FO_ID, quantity: 0.7, unit_id: null, use_size_calc: true },
      ],
    });
  });

  it("blocks Lanjut with the message at Bahan when the editor removes every line (AC110)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");
    fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bahan FO-ALK" }));
    fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bahan KA-0.6MM" }));

    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));

    expect(await screen.findByText("Resep minimal punya 1 bahan baku")).toBeTruthy();
    expect(currentStep()).toBe("Resep");
    expect(state.update).not.toHaveBeenCalled();
  });

  it("shows an Alert with Muat Ulang when the recipe cannot load, and the save sends no recipe", async () => {
    state.recipeError = true;
    renderEditWithRecipe(undefined);
    await goToStep("Resep");

    expect(screen.getByText("Resep tidak dapat dimuat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    expect(state.refetchRecipe).toHaveBeenCalledTimes(1);

    await goTinjauAndSave();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0][0].body).not.toHaveProperty("recipe");
  });

  it("shows a loading text while the recipe loads", async () => {
    renderEditWithRecipe(undefined);
    await goToStep("Resep");

    expect(screen.getByText("Memuat resep...")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
  });

  it("locks the step while the status is New Launching and the save sends no recipe (BR55, AC119)", async () => {
    renderEditWithRecipe(storedRecipe(), RECIPE_KEYS, { status: "NEW_LAUNCHING" });
    await goToStep("Resep");

    expect(screen.getByText("Resep bisa diisi setelah status Active atau Discontinue")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();

    await goTinjauAndSave();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0][0].body).not.toHaveProperty("recipe");
  });

  it("offers Tambah Bahan Baru only with item:rm:write (BR51, AC111)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");
    expect(screen.queryByRole("button", { name: "Tambah Bahan Baru" })).toBeNull();
    cleanup();

    renderEditWithRecipe(storedRecipe(), [...RECIPE_KEYS, PERMISSIONS.item.rmWrite]);
    await goToStep("Resep");
    expect(screen.getByRole("button", { name: "Tambah Bahan Baru" })).toBeTruthy();
  });
});

describe("Tinjau section Resep (BR54, AC118)", () => {
  it("lists each line with its unit, the value in the item unit, and Ubah opens the step Resep", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Tinjau");

    const heading = screen.getByRole("heading", { name: "Resep" });
    const section = within(heading.closest("div.rounded-md") as HTMLElement);
    const rows = section.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("FO-ALK");
    expect(rows[1]?.textContent).toContain("KA-0.6MM");
    expect(section.getByText("KA-0.6MM")).toBeTruthy();
    expect(section.getByText("1 PCS KTP")).toBeTruthy();
    expect(section.getByText("= 0,001437 KG")).toBeTruthy();
    expect(section.getByText("10,85 ML")).toBeTruthy();
    expect(section.getByText("Keterangan")).toBeTruthy();
    fireEvent.click(section.getByRole("button", { name: "Ubah" }));

    await waitFor(() => expect(currentStep()).toBe("Resep"));
  });

  it("shows the stored lines, not the changed ones, when New Launching stops the save from sending the recipe (FS09)", async () => {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");
    fireEvent.change(screen.getAllByLabelText("Kuantitas bahan")[0] as HTMLElement, { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    await waitFor(() => expect(currentStep()).toBe("Detail"));
    fireEvent.click(screen.getByRole("combobox", { name: /^Status/ }));
    fireEvent.click(await screen.findByRole("option", { name: "New Launching" }));
    await goToStep("Tinjau");

    const heading = screen.getByRole("heading", { name: "Resep" });
    const section = within(heading.closest("div.rounded-md") as HTMLElement);
    expect(section.getByText("Resep tidak diubah")).toBeTruthy();
    expect(section.getByText("10,85 ML")).toBeTruthy();
    expect(section.queryByText("11 ML")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0][0].body).not.toHaveProperty("recipe");
  });

  it("says Resep tidak diubah, without lines, when the stored recipe did not load (FS09)", async () => {
    state.recipeError = true;
    renderEditWithRecipe(undefined);
    await goToStep("Tinjau");

    const heading = screen.getByRole("heading", { name: "Resep" });
    const section = within(heading.closest("div.rounded-md") as HTMLElement);
    expect(section.getByText("Resep tidak diubah")).toBeTruthy();
    expect(section.queryByText("Tanpa resep")).toBeNull();
    expect(section.queryByText("Keterangan")).toBeNull();
  });

  it("says Tanpa resep for an item with no line, and has no section without the key", async () => {
    renderEditWithRecipe(storedRecipe({ description: null, lines: [], line_count: 0 }));
    await goToStep("Tinjau");
    expect(screen.getByText("Tanpa resep")).toBeTruthy();
    cleanup();

    renderEditWithRecipe(undefined, []);
    await goToStep("Tinjau");
    expect(screen.queryByRole("heading", { name: "Resep" })).toBeNull();
  });
});

describe("create with the step Resep (AC54, AC55, AC109)", () => {
  it("sends the FG item, the new RM item, and its line in one body (AC54, BR51, AC113)", async () => {
    await createUntilResep();
    addNewRmRow();
    expect(document.querySelector("[data-unit-text]")?.textContent).toBe("PCS");

    await goToStep("Tinjau");
    const heading = screen.getByRole("heading", { name: "Resep" });
    const section = within(heading.closest("div.rounded-md") as HTMLElement);
    expect(section.getByText("BTL-NEW")).toBeTruthy();
    expect(section.getByText("1 PCS")).toBeTruthy();
    expect(section.getByText("Baru")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    const body = state.create.mock.calls[0][0];
    expect(body.sku).toBe("NEW-FG-1");
    expect(body.recipe).toStrictEqual({
      description: null,
      items: [{ new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" }, quantity: 1, use_size_calc: false }],
    });
  });

  it("sends no recipe when the editor leaves the step empty (AC109, BR50)", async () => {
    await createUntilResep();
    expect(screen.getByText("Opsional. Kosongkan jika produk ini belum punya resep.")).toBeTruthy();

    await goTinjauAndSave();

    await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
    expect(state.create.mock.calls[0][0]).not.toHaveProperty("recipe");
  });

  it("shows a 409 SKU_TAKEN at the SKU of the new row in the step Resep (AC55)", async () => {
    state.create.mockRejectedValueOnce(new ApiClientError(409, "SKU sudah dipakai item lain", {
      code: "SKU_TAKEN",
      details: [{ code: "custom", path: ["recipe", "items", 0, "new_item", "sku"], message: "SKU sudah dipakai item lain" }],
    }));
    await createUntilResep();
    addNewRmRow();

    await goTinjauAndSave();

    expect(await screen.findByText("SKU sudah dipakai item lain")).toBeTruthy();
    expect(currentStep()).toBe("Resep");
    expect(screen.queryByRole("region", { name: "Tinjau" })).toBeNull();
  });
});

describe("recipe refusals of the save (AC115, AC116, BR38)", () => {
  async function saveEditWithChange() {
    renderEditWithRecipe(storedRecipe());
    await goToStep("Resep");
    fireEvent.change(screen.getAllByLabelText("Kuantitas bahan")[0] as HTMLElement, { target: { value: "11" } });
    await goTinjauAndSave();
  }

  it("shows INVALID_RECIPE_UNIT at the unit of its row and opens the step Resep", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(400, "Satuan tidak ada di konversi bahan", {
      code: "INVALID_RECIPE_UNIT", details: { lines: [{ index: 1 }] },
    }));

    await saveEditWithChange();

    expect(await screen.findByText("Satuan tidak ada di konversi bahan")).toBeTruthy();
    expect(currentStep()).toBe("Resep");
  });

  it("shows INVALID_RECIPE_COMPONENT at the component of its row", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(400, "Satu atau lebih bahan baku tidak ditemukan atau tidak valid", {
      code: "INVALID_RECIPE_COMPONENT", details: { lines: [{ index: 0, reason: "TRASHED" }] },
    }));

    await saveEditWithChange();

    expect(await screen.findByText("Satu atau lebih bahan baku tidak ditemukan atau tidak valid")).toBeTruthy();
    expect(currentStep()).toBe("Resep");
  });

  it("shows RECIPE_LOOP as an Alert with the chain in the step", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(400, "Resep berputar: GOR-30 → KA-1 → GOR-30", {
      code: "RECIPE_LOOP", details: { chain: ["GOR-30", "KA-1", "GOR-30"] },
    }));

    await saveEditWithChange();

    expect(await screen.findByText("Resep berputar: GOR-30 → KA-1 → GOR-30")).toBeTruthy();
    expect(currentStep()).toBe("Resep");
  });
});
