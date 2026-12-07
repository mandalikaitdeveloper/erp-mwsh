/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { unitOptionsFor } from "@erp/shared/lib/unit-ratio";
import type { ResponseProductionRecipeDTO } from "@erp/shared/production/recipe/recipe.schema";
import { RecipeSheet } from "@/features/production/recipe/components/recipe-sheet";
import { PRODUCTION_RECIPE_KEY } from "@/features/production/recipe/recipe.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
}));

const service = vi.hoisted(() => ({
  list: vi.fn(),
  lookupComponents: vi.fn(),
  detail: vi.fn(),
  componentDetail: vi.fn(),
  save: vi.fn(),
  destroy: vi.fn(),
}));

// jsdom has no ResizeObserver; the Radix Switch of Size-Calc needs it (test plumbing only).
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
// jsdom has no scrollIntoView or pointer capture; the Radix Select of the unit cell needs both (test plumbing only).
Element.prototype.scrollIntoView = () => undefined;
Element.prototype.hasPointerCapture = () => false;

vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/production/recipe/recipe.service", () => service);

const WRITE = PERMISSIONS.production.recipeWrite;
const READ = PERMISSIONS.production.recipeRead;

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const GOR_ID = guid(1);
const MYS_ID = guid(2);
const FO_ID = guid(4);
const BTL_ID = guid(5);

const LINE_FO = {
  component_item_id: FO_ID, component_sku: "FO-AAA", component_name: "FRAGRANCE OIL AAA", component_unit: "ML",
  component_type: "RM" as const, quantity: 0.9, use_size_calc: true, valid: true, invalid_reason: null,
};
const LINE_BTL_TRASHED = {
  component_item_id: BTL_ID, component_sku: "BTL-30", component_name: "BOTOL 30ML", component_unit: "PCS",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: false, invalid_reason: "TRASHED" as const,
};

function recipe(overrides: Partial<ResponseProductionRecipeDTO> = {}): ResponseProductionRecipeDTO {
  return {
    item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE",
    description: "Parfum", line_count: 2, lines: [LINE_FO, LINE_BTL_TRASHED], updated_by: "Mikael",
    updated_at: new Date("2026-11-20T03:00:00.000Z"), version: 3, ...overrides,
  };
}

const GOR_TARGET = { item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", line_count: 2 };
const MYS_TARGET = { item_id: MYS_ID, sku: "MYS-50", name: "MYSTIC 50ML", line_count: 0 };

const LOOKUP_FO = { item_id: FO_ID, sku: "FO-AAA", name: "FRAGRANCE OIL AAA", unit: "ML", type: "RM" as const };

type RenderOptions = {
  target?: typeof GOR_TARGET;
  canWrite?: boolean;
  onOpenChange?: (open: boolean) => void;
};

function renderSheet({ target = GOR_TARGET, canWrite = true, onOpenChange = vi.fn() }: RenderOptions = {}) {
  state.permissions = canWrite ? [WRITE, READ] : [READ];
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  render(
    <QueryClientProvider client={qc}>
      <Provider store={store}>
        <RecipeSheet target={target} open onOpenChange={onOpenChange} />
      </Provider>
    </QueryClientProvider>,
  );
  return { qc, store, onOpenChange };
}

/** The body of the save request: the first call of the save service. */
function savedBody(call = 0) {
  return service.save.mock.calls[call]?.[1];
}

describe("recipe sheet (ui.md Edit sheet, BR9, BR11, BR32, BR33, BR35)", () => {
  beforeEach(() => {
    service.detail.mockReset();
    service.save.mockReset();
    service.lookupComponents.mockReset();
    service.lookupComponents.mockResolvedValue({ items: [LOOKUP_FO], total: 1, page: 1, take: 20 });
    service.detail.mockResolvedValue(recipe());
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the visible labels Kuantitas and Size-Calc on every line, so a narrow screen names the fields", async () => {
    renderSheet();

    await screen.findAllByLabelText("Kuantitas bahan");
    const switches = screen.getAllByRole("switch", { name: "Size-Calc" });
    expect(switches).toHaveLength(2);
    for (const sw of switches) {
      // The header row is hidden on narrow screens, so each line must carry its own label text (ui.md Edit sheet).
      const line = sw.closest(".rounded-md");
      if (!line) throw new Error("line container missing");
      expect(within(line as HTMLElement).getByText("Kuantitas")).toBeTruthy();
      expect(within(line as HTMLElement).getByText("Size-Calc")).toBeTruthy();
      expect(within(line as HTMLElement).getByRole("button", { name: /^Keluarkan Bahan/ })).toBeTruthy();
    }
  });

  it("AC13: shows the pill Tidak valid and its reason on a line whose component is in Trash", async () => {
    renderSheet();

    expect(await screen.findByText("Tidak valid")).toBeTruthy();
    expect(screen.getByText("Bahan ini ada di Sampah.")).toBeTruthy();
  });

  it("AC13: a save that holds the invalid line shows the server message; after the line is removed the save succeeds", async () => {
    service.save
      .mockRejectedValueOnce(new ApiClientError(400, "Bahan BTL-30 ada di Sampah.", { code: "INVALID_RECIPE_COMPONENT" }))
      .mockResolvedValueOnce(recipe({ lines: [LINE_FO], line_count: 1, version: 4 }));
    const { store } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Bahan BTL-30 ada di Sampah.")).toBeTruthy();
    expect(store.get(notificationAtom).message).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bahan BTL-30" }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(2));
    expect(savedBody(1)).toEqual({
      version: 3,
      description: "Parfum",
      items: [{ component_item_id: FO_ID, quantity: 0.9, unit_id: null, use_size_calc: true }],
    });
  });

  it("AC63: saves two lines of one component with their own quantity and size flag", async () => {
    service.detail.mockResolvedValue(recipe({
      lines: [
        { ...LINE_FO, quantity: 10.85, use_size_calc: false },
        { ...LINE_FO, quantity: 0.7, use_size_calc: true },
      ],
      line_count: 2,
    }));
    service.save.mockResolvedValueOnce(recipe());
    renderSheet();
    await screen.findAllByLabelText("Kuantitas bahan");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    expect(savedBody()).toEqual({
      version: 3,
      description: "Parfum",
      items: [
        { component_item_id: FO_ID, quantity: 10.85, unit_id: null, use_size_calc: false },
        { component_item_id: FO_ID, quantity: 0.7, unit_id: null, use_size_calc: true },
      ],
    });
  });

  it("AC64: shows the server loop message at the top of the body and changes nothing", async () => {
    service.save.mockRejectedValueOnce(new ApiClientError(
      400,
      "Resep berputar: KTB-GOR → KEM-GIF → KTB-GOR. Keluarkan salah satu bahan.",
      { code: "RECIPE_LOOP", details: { chain: ["KTB-GOR", "KEM-GIF", "KTB-GOR"] } },
    ));
    const { store, onOpenChange } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Resep berputar: KTB-GOR → KEM-GIF → KTB-GOR. Keluarkan salah satu bahan.")).toBeTruthy();
    expect(store.get(notificationAtom).message).toBe("");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("AC65: a stale save shows the Alert with Muat Ulang, and Muat Ulang loads the current recipe", async () => {
    service.save.mockRejectedValueOnce(new ApiClientError(409, "Versi resep lama.", { code: "STALE_VERSION" }));
    renderSheet();
    await screen.findByText("Tidak valid");
    service.detail.mockResolvedValue(recipe({ description: "Parfum baru", version: 4 }));

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Resep sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect((screen.getByLabelText("Keterangan") as HTMLTextAreaElement).value).toBe("Parfum baru"));
    expect(service.detail).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
  });

  it("AC65 (lost answer): the uncertain notice stays after a resend that answers STALE_VERSION, and never shows success", async () => {
    service.save
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockRejectedValueOnce(new ApiClientError(409, "Versi resep lama.", { code: "STALE_VERSION" }));
    const { store } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
    expect((screen.getByLabelText("Keterangan") as HTMLTextAreaElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));

    expect(await screen.findByText("Status penyimpanan belum pasti. Resep sudah berubah sejak Anda membukanya, mungkin oleh simpanan ini.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
    expect(store.get(notificationAtom).message).toBe("");
    expect(service.save).toHaveBeenCalledTimes(2);
    expect(savedBody(1)).toEqual(savedBody(0));

    service.detail.mockResolvedValue(recipe({ description: "Parfum baru", version: 4 }));
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect((screen.getByLabelText("Keterangan") as HTMLTextAreaElement).value).toBe("Parfum baru"));
    expect(screen.queryByText("Status penyimpanan belum pasti. Resep sudah berubah sejak Anda membukanya, mungkin oleh simpanan ini.")).toBeNull();
  });

  it("AC65 (lost answer): a resend that succeeds closes the sheet with the success toast", async () => {
    service.save
      .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")))
      .mockResolvedValueOnce(recipe({ version: 4 }));
    const { store, onOpenChange } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(store.get(notificationAtom).message).toBe("Resep GOR-30 disimpan");
  });

  it("AC65 (lost answer): closing while the outcome is uncertain asks before the sheet closes", async () => {
    service.save.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    const { onOpenChange } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Status penyimpanan belum pasti");
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("AC73: creates the first recipe of MYS-50 with one line and sends the version it loaded", async () => {
    service.detail.mockResolvedValue(recipe({
      item_id: MYS_ID, sku: "MYS-50", name: "MYSTIC 50ML", description: null, line_count: 0, lines: [], version: 7,
    }));
    service.save.mockResolvedValueOnce(recipe({ item_id: MYS_ID, sku: "MYS-50", lines: [LINE_FO], line_count: 1, version: 8 }));
    const { store, onOpenChange } = renderSheet({ target: MYS_TARGET });

    fireEvent.click(await screen.findByRole("button", { name: "Tambah Bahan" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Pilih bahan" }));
    fireEvent.click(await screen.findByRole("button", { name: /FO-AAA/ }));
    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Buat" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(service.lookupComponents).toHaveBeenCalledWith(expect.objectContaining({ recipe_item_id: MYS_ID }));
    expect(service.save.mock.calls).toEqual([[MYS_ID, {
      version: 7,
      description: null,
      items: [{ component_item_id: FO_ID, quantity: 1, unit_id: null, use_size_calc: false }],
    }]]);
    expect(store.get(notificationAtom).message).toBe("Resep MYS-50 disimpan");
  });

  it("BR33: a successful save patches the cached detail and the cached list rows before it invalidates (L130)", async () => {
    service.save.mockResolvedValueOnce(recipe({ description: "Parfum baru", line_count: 1, lines: [LINE_FO], version: 4 }));
    const { qc } = renderSheet();
    await screen.findByText("Tidak valid");
    const listKey = [PRODUCTION_RECIPE_KEY, "list", { recipe_state: "with_recipe" }];
    qc.setQueryData(listKey, {
      pages: [{ items: [{ item_id: GOR_ID, sku: "GOR-30", description: "Parfum", line_count: 2, version: 3 }], total: 1, page: 1, take: 50 }],
      pageParams: [1],
    });
    let listAtInvalidate: unknown = null;
    vi.spyOn(qc, "invalidateQueries").mockImplementation(async () => {
      listAtInvalidate = qc.getQueryData(listKey);
    });

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(listAtInvalidate).not.toBeNull());
    expect(qc.getQueryData([PRODUCTION_RECIPE_KEY, "detail", GOR_ID])).toMatchObject({ version: 4, description: "Parfum baru" });
    expect(listAtInvalidate).toMatchObject({ pages: [{ items: [{ item_id: GOR_ID, description: "Parfum baru", line_count: 1, version: 4 }] }] });
  });

  it("the unsaved guard asks Buang perubahan? before a close with changes, and closes at once without changes", async () => {
    const { onOpenChange } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    cleanup();

    const second = renderSheet();
    await screen.findByText("Tidak valid");
    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum diubah" } });
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));

    expect(await screen.findByText("Buang perubahan?")).toBeTruthy();
    expect(second.onOpenChange).not.toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Buang" }));
    expect(second.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("holds submit while the detail is in error (L197) and offers Muat Ulang", async () => {
    service.detail.mockRejectedValue(new ApiClientError(404, "Resep tidak ditemukan.", { code: "ITEM_NOT_FOUND" }));
    renderSheet();

    expect(await screen.findByText("Resep tidak dapat dimuat")).toBeTruthy();
    const save = screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(service.save).not.toHaveBeenCalled();
  });

  it("a user without write sees the lines read-only and no footer action", async () => {
    renderSheet({ canWrite: false });
    await screen.findByText("Tidak valid");

    expect((screen.getByLabelText("Keterangan") as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
    expect((screen.getByRole("button", { name: "Keluarkan Bahan BTL-30" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Batal" })).toBeNull();
  });

  it("refuses a submit from a user without write, so no save request leaves the sheet (FS01)", async () => {
    renderSheet({ canWrite: false });
    await screen.findByText("Tidak valid");
    const form = screen.getByRole("dialog").querySelector("form");
    expect(form).not.toBeNull();

    await act(async () => {
      fireEvent.submit(form as HTMLFormElement);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(service.save).not.toHaveBeenCalled();
  });

  it("a confirmed 403 failure shows the server message in the sheet and no global toast", async () => {
    service.save.mockRejectedValueOnce(new ApiClientError(403, "Anda tidak punya izin menyimpan resep.", { code: "FORBIDDEN" }));
    const { store } = renderSheet();
    await screen.findByText("Tidak valid");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await screen.findByText("Anda tidak punya izin menyimpan resep.")).toBeTruthy();
    expect(store.get(errorAtom).message).toBe("");
  });
});

// Fixture of AC86/AC98: conversion "Absorb 0.6MM" (base KG). The options come from the shared helper, as the server builds them (L275).
const KG = { id: 1, name: "KG" };
const PACK = { id: 2, name: "PACK" };
const LEMBAR = { id: 3, name: "LEMBAR" };
const ABSORB_OPTIONS = unitOptionsFor(KG, {
  base_unit: KG,
  levels: [
    { parent_unit: KG, parent_quantity: 5000, child_unit: PACK, child_quantity: 150 },
    { parent_unit: PACK, parent_quantity: 1, child_unit: LEMBAR, child_quantity: 100 },
    { parent_unit: LEMBAR, parent_quantity: 1, child_unit: { id: 4, name: "PCS KTP" }, child_quantity: 232 },
    { parent_unit: LEMBAR, parent_quantity: 1, child_unit: { id: 5, name: "PCS KTL" }, child_quantity: 256 },
    { parent_unit: LEMBAR, parent_quantity: 1, child_unit: { id: 6, name: "PCS KTP-PEL" }, child_quantity: 580 },
  ],
});
const KA_ID = guid(7);
const LOOKUP_KA = { item_id: KA_ID, sku: "KA-0.6MM", name: "KERTAS ABSORB 0.6MM", unit: "KG", type: "RM" as const, unit_options: ABSORB_OPTIONS };
const LOOKUP_BTL = {
  item_id: BTL_ID, sku: "BTL-30", name: "BOTOL 30ML", unit: "PCS", type: "RM" as const,
  unit_options: [{ unit_id: 9, name: "PCS", ratio: { n: "1", d: "1" } }],
};
const LINE_KA = {
  component_item_id: KA_ID, component_sku: "KA-0.6MM", component_name: "KERTAS ABSORB 0.6MM", component_unit: "KG",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
  unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437", unit_options: ABSORB_OPTIONS,
};

const EMPTY_MYS = recipe({ item_id: MYS_ID, sku: "MYS-50", name: "MYSTIC 50ML", description: null, line_count: 0, lines: [], version: 7 });

/** Opens the picker of the only line and picks an item of the lookup by its SKU. */
async function pickComponent(sku: RegExp) {
  fireEvent.click(screen.getByRole("combobox", { name: "Pilih bahan" }));
  fireEvent.click(await screen.findByRole("button", { name: sku }));
}

describe("recipe sheet unit of a line (ui.md F1, BR37, BR43, AC86, AC98)", () => {
  beforeEach(() => {
    service.detail.mockReset();
    service.save.mockReset();
    service.lookupComponents.mockReset();
    service.lookupComponents.mockResolvedValue({ items: [LOOKUP_KA, LOOKUP_BTL], total: 2, page: 1, take: 20 });
    service.detail.mockResolvedValue(EMPTY_MYS);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("AC98: picking KA-0.6MM shows the unit select with KG selected, then PACK, LEMBAR, PCS KTP, PCS KTL, PCS KTP-PEL", async () => {
    renderSheet({ target: MYS_TARGET });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah Bahan" }));

    await pickComponent(/KA-0\.6MM/);

    const select = screen.getByRole("combobox", { name: "Satuan bahan" });
    expect(select.textContent).toContain("KG (satuan item)");
    fireEvent.click(select);
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["KG (satuan item)", "PACK", "LEMBAR", "PCS KTP", "PCS KTL", "PCS KTP-PEL"]);
  });

  it("AC98: picking PCS KTP and typing 1 shows = 0,001437 KG under the quantity; the item unit shows nothing", async () => {
    renderSheet({ target: MYS_TARGET });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah Bahan" }));
    await pickComponent(/KA-0\.6MM/);

    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "1" } });
    expect(screen.queryByText(/^= /)).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "Satuan bahan" }));
    fireEvent.click(await screen.findByRole("option", { name: "PCS KTP" }));

    expect(await screen.findByText("= 0,001437 KG")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "1000" } });
    expect(await screen.findByText("= 1,436782 KG")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "" } });
    await waitFor(() => expect(screen.queryByText(/^= /)).toBeNull());
  });

  it("AC98: changing the component to BTL-30 resets the unit to its item unit PCS; the quantity stays", async () => {
    renderSheet({ target: MYS_TARGET });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah Bahan" }));
    await pickComponent(/KA-0\.6MM/);
    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan bahan" }));
    fireEvent.click(await screen.findByRole("option", { name: "PCS KTP" }));
    await screen.findByText("= 0,001437 KG");

    await pickComponent(/BTL-30/);

    // A component without a conversion shows its item unit as plain text, not a select (ui.md F1).
    expect(screen.queryByRole("combobox", { name: "Satuan bahan" })).toBeNull();
    expect(screen.getByText("PCS", { selector: "[data-unit-text]" })).toBeTruthy();
    expect(screen.queryByText(/^= /)).toBeNull();
    expect((screen.getByLabelText("Kuantitas bahan") as HTMLInputElement).value).toBe("1");
    service.save.mockResolvedValueOnce(recipe({ item_id: MYS_ID, lines: [LINE_FO], line_count: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Buat" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    expect(savedBody()).toEqual({
      version: 7,
      description: null,
      items: [{ component_item_id: BTL_ID, quantity: 1, unit_id: null, use_size_calc: false }],
    });
  });

  it("AC86: saves the chosen unit as unit_id, and null for the item unit", async () => {
    service.save.mockResolvedValueOnce(recipe({ item_id: MYS_ID, lines: [LINE_KA], line_count: 1 }));
    renderSheet({ target: MYS_TARGET });
    fireEvent.click(await screen.findByRole("button", { name: "Tambah Bahan" }));
    await pickComponent(/KA-0\.6MM/);
    fireEvent.change(screen.getByLabelText("Kuantitas bahan"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Satuan bahan" }));
    fireEvent.click(await screen.findByRole("option", { name: "PCS KTP" }));

    fireEvent.click(screen.getByRole("button", { name: "Buat" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    expect(savedBody().items).toEqual([{ component_item_id: KA_ID, quantity: 1, unit_id: 4, use_size_calc: false }]);
  });

  it("a loaded line shows its saved unit and its value, and a save keeps the unit_id", async () => {
    service.detail.mockResolvedValue(recipe({ lines: [LINE_KA], line_count: 1 }));
    service.save.mockResolvedValueOnce(recipe({ lines: [LINE_KA], line_count: 1, version: 4 }));
    renderSheet();

    const select = await screen.findByRole("combobox", { name: "Satuan bahan" });
    expect(select.textContent).toContain("PCS KTP");
    expect(await screen.findByText("= 0,001437 KG")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum diubah" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    expect(savedBody().items).toEqual([{ component_item_id: KA_ID, quantity: 1, unit_id: 4, use_size_calc: false }]);
  });

  it("BR3: a loaded quantity shows with a decimal comma and a save sends the same number", async () => {
    const stored = [{ ...LINE_KA, quantity: 10.85 }, { ...LINE_KA, quantity: 0.7, unit_id: null, unit: "KG" }];
    service.detail.mockResolvedValue(recipe({ lines: stored, line_count: 2 }));
    service.save.mockResolvedValueOnce(recipe({ lines: stored, line_count: 2, version: 4 }));
    renderSheet();

    await waitFor(() => expect(screen.getAllByLabelText("Kuantitas bahan")).toHaveLength(2));
    expect(screen.getAllByLabelText("Kuantitas bahan").map((input) => (input as HTMLInputElement).value)).toEqual(["10,85", "0,7"]);
    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum diubah" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    expect(savedBody().items).toEqual([
      { component_item_id: KA_ID, quantity: 10.85, unit_id: 4, use_size_calc: false },
      { component_item_id: KA_ID, quantity: 0.7, unit_id: null, use_size_calc: false },
    ]);
  });

  it("a user without write sees the unit but cannot change it", async () => {
    service.detail.mockResolvedValue(recipe({ lines: [LINE_KA], line_count: 1 }));
    renderSheet({ canWrite: false });

    const select = (await screen.findByRole("combobox", { name: "Satuan bahan" })) as HTMLButtonElement;
    expect(select.disabled).toBe(true);
  });

  it("AC90: a 400 INVALID_RECIPE_UNIT shows the server message at its row and the sheet stays open", async () => {
    service.detail.mockResolvedValue(recipe({ lines: [LINE_KA, { ...LINE_KA, unit_id: null, unit: "KG", quantity: 0.002 }], line_count: 2 }));
    service.save.mockRejectedValueOnce(new ApiClientError(
      400,
      "Satuan tidak ada di konversi bahan",
      { code: "INVALID_RECIPE_UNIT", details: { lines: [{ index: 0 }] } },
    ));
    const { onOpenChange } = renderSheet();
    await screen.findAllByRole("combobox", { name: "Satuan bahan" });

    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum diubah" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    const message = await screen.findByText("Satuan tidak ada di konversi bahan");
    const [firstLine, secondLine] = screen.getAllByLabelText("Kuantitas bahan").map((input) => input.closest(".rounded-md") as HTMLElement);
    expect(firstLine?.contains(message)).toBe(true);
    expect(secondLine?.contains(message)).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("FS09: a line removed while the save is pending moves the INVALID_RECIPE_UNIT message to the strip, not to another row", async () => {
    service.detail.mockResolvedValue(recipe({ lines: [LINE_KA, { ...LINE_KA, unit_id: null, unit: "KG", quantity: 0.002 }], line_count: 2 }));
    let rejectSave: (error: unknown) => void = () => undefined;
    service.save.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectSave = reject; }));
    renderSheet();
    await screen.findAllByRole("combobox", { name: "Satuan bahan" });

    fireEvent.change(screen.getByLabelText("Keterangan"), { target: { value: "Parfum diubah" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1));
    // The editor removes the first line, the one the server will refuse.
    fireEvent.click(screen.getAllByRole("button", { name: "Keluarkan Bahan KA-0.6MM" })[0] as HTMLElement);
    await waitFor(() => expect(screen.getAllByLabelText("Kuantitas bahan")).toHaveLength(1));
    await act(async () => {
      rejectSave(new ApiClientError(400, "Satuan tidak ada di konversi bahan", { code: "INVALID_RECIPE_UNIT", details: { lines: [{ index: 0 }] } }));
    });

    const message = await screen.findByText("Satuan tidak ada di konversi bahan");
    const remainingLine = screen.getByLabelText("Kuantitas bahan").closest(".rounded-md") as HTMLElement;
    expect(remainingLine.contains(message)).toBe(false);
    expect(within(screen.getByRole("dialog")).getAllByText("Satuan tidak ada di konversi bahan")).toHaveLength(1);
  });
});
