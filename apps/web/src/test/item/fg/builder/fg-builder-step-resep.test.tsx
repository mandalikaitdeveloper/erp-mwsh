// @vitest-environment jsdom
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { unitOptionsFor } from "@erp/shared/lib/unit-ratio";
import { Form } from "@/components/ui/form/main";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import { FgBuilderStepResep, type FgBuilderStepResepProps } from "@/features/item/fg/builder/components/fg-builder-step-resep";
import type { RecipeLineLabel } from "@/features/production/recipe/components/recipe-sheet-lines";
import { lookupComponents } from "@/features/production/recipe/recipe.service";
import { CATEGORIES, queryStub } from "../../fixtures";

vi.mock("@/features/item/category/use-item-categories", () => ({ useItemCategories: vi.fn() }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: vi.fn() }));
vi.mock("@/features/production/recipe/recipe.service", () => ({ lookupComponents: vi.fn() }));

class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: [{ id: 1, slug: "pcs", name: "PCS" }], total: 1, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FO_ID = guid(4);
const KA_ID = guid(7);

// Fixture of AC114: conversion "Absorb 0.6MM" (base KG). The options come from the shared helper, as the server builds them (L275).
const KG = { id: 1, name: "KG" };
const ABSORB_OPTIONS = unitOptionsFor(KG, {
  base_unit: KG,
  levels: [
    { parent_unit: KG, parent_quantity: 5000, child_unit: { id: 2, name: "PACK" }, child_quantity: 150 },
    { parent_unit: { id: 2, name: "PACK" }, parent_quantity: 1, child_unit: { id: 3, name: "LEMBAR" }, child_quantity: 100 },
    { parent_unit: { id: 3, name: "LEMBAR" }, parent_quantity: 1, child_unit: { id: 4, name: "PCS KTP" }, child_quantity: 232 },
  ],
});

const LABELS: Record<string, RecipeLineLabel> = {
  [FO_ID]: { sku: "FO-ALK", name: "FRAGRANCE OIL ALK", type: "RM", unit: "ML", unitOptions: [], valid: true, invalidReason: null },
  [KA_ID]: { sku: "KA-0.6MM", name: "KERTAS ABSORB 0.6MM", type: "RM", unit: "KG", unitOptions: ABSORB_OPTIONS, valid: true, invalidReason: null },
};

type Recipe = NonNullable<FgBuilderFormValues["recipe"]>;
const EMPTY: Recipe = { description: "", items: [] };
const FO_ROW = { component_item_id: FO_ID, quantity: "10.85", unit_id: null, use_size_calc: false };
const NEW_ROW = {
  component_item_id: "",
  new_item: { sku: "BTL-NEW", name: "BOTOL BARU", category: "Botol", unit: "PCS" },
  quantity: "1",
  unit_id: null,
  use_size_calc: false,
};

type HarnessProps = Partial<FgBuilderStepResepProps> & {
  recipe?: Recipe;
  serverErrors?: Array<{ path: "recipe.items" | `recipe.items.${number}.new_item.sku`; message: string }>;
};

function Harness({ recipe = EMPTY, serverErrors = [], ...props }: HarnessProps) {
  const form = useForm<FgBuilderFormValues>({ defaultValues: { recipe } });
  useEffect(() => {
    for (const error of serverErrors) form.setError(error.path, { type: "server", message: error.message });
    // The errors are set once after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Form methods={form} onSubmit={(event) => event.preventDefault()}>
      <FgBuilderStepResep
        control={form.control}
        itemId={undefined}
        edit={false}
        locked={false}
        canCreateRm
        load={{ status: "ready", onRetry: vi.fn() }}
        labelById={LABELS}
        onPick={vi.fn()}
        recipeAlert={null}
        {...props}
      />
    </Form>
  );
}

function renderStep(props: HarnessProps = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><Harness {...props} /></QueryClientProvider>);
}

describe("step Resep of a create (ui.md F2)", () => {
  it("shows the optional hint, the empty count, and both add buttons (BR50, BR51)", () => {
    renderStep();

    expect(screen.getByText("Opsional. Kosongkan jika produk ini belum punya resep.")).toBeTruthy();
    expect(screen.getByText("Bahan (0)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Bahan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah Bahan Baru" })).toBeTruthy();
    expect(screen.getByLabelText("Keterangan")).toBeTruthy();
  });

  it("hides the hint in edit mode", () => {
    renderStep({ edit: true });

    expect(screen.queryByText("Opsional. Kosongkan jika produk ini belum punya resep.")).toBeNull();
  });

  it("hides Tambah Bahan Baru without the key item:rm:write (AC111)", () => {
    renderStep({ canCreateRm: false });

    expect(screen.getByRole("button", { name: "Tambah Bahan" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan Baru" })).toBeNull();
  });

  it("Tambah Bahan adds an empty line with a picker, a quantity, and Size-Calc", () => {
    renderStep();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Bahan" }));

    expect(screen.getByText("Bahan (1)")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Pilih bahan" })).toBeTruthy();
    expect(screen.getByLabelText("Kuantitas bahan")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Size-Calc" })).toBeTruthy();
  });

  it("Tambah Bahan Baru adds one row Baru with SKU, Nama, Kategori, Satuan, a quantity, and no unit select (Q-F2-8, AC113)", () => {
    renderStep();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Bahan Baru" }));

    expect(screen.getByText("Bahan (1)")).toBeTruthy();
    expect(screen.getByText("Baru")).toBeTruthy();
    expect(screen.getByLabelText("SKU bahan baru")).toBeTruthy();
    expect(screen.getByLabelText("Nama bahan baru")).toBeTruthy();
    expect(screen.getByText("Kategori")).toBeTruthy();
    // Two labels: the field Satuan of the new item and the column of the line unit (read-only text).
    expect(screen.getAllByText("Satuan")).toHaveLength(2);
    expect(screen.getByLabelText("Kuantitas bahan")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Satuan bahan" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Pilih bahan" })).toBeNull();
  });

  it("asks the component lookup without an exclude id when the create has no FG id (BR6, FA04)", async () => {
    vi.mocked(lookupComponents).mockResolvedValue({ items: [], total: 0, page: 1, take: 20 });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Bahan" }));

    fireEvent.click(screen.getByRole("combobox", { name: "Pilih bahan" }));

    await waitFor(() => expect(lookupComponents).toHaveBeenCalledTimes(1));
    expect(vi.mocked(lookupComponents).mock.calls[0]?.[0]).not.toHaveProperty("recipe_item_id");
  });

  it("asks the component lookup to leave out the FG item of an edit (BR6)", async () => {
    vi.mocked(lookupComponents).mockResolvedValue({ items: [], total: 0, page: 1, take: 20 });
    renderStep({ itemId: guid(1), edit: true });
    fireEvent.click(screen.getByRole("button", { name: "Tambah Bahan" }));

    fireEvent.click(screen.getByRole("combobox", { name: "Pilih bahan" }));

    await waitFor(() => expect(lookupComponents).toHaveBeenCalledTimes(1));
    expect(vi.mocked(lookupComponents).mock.calls[0]?.[0]).toMatchObject({ recipe_item_id: guid(1) });
  });

  it("Keluarkan Bahan removes the line", () => {
    renderStep({ recipe: { description: "", items: [FO_ROW] } });

    fireEvent.click(screen.getByRole("button", { name: "Keluarkan Bahan FO-ALK" }));

    expect(screen.getByText("Bahan (0)")).toBeTruthy();
  });
});

describe("lines of the step Resep", () => {
  it("renders two lines of one component with their own quantity (AC71, BR35)", () => {
    renderStep({ recipe: { description: "", items: [FO_ROW, { ...FO_ROW, quantity: "0.70", use_size_calc: true }] } });

    const quantities = screen.getAllByLabelText("Kuantitas bahan");
    expect(quantities.map((input) => (input as HTMLInputElement).value)).toEqual(["10.85", "0.70"]);
    expect(screen.getAllByRole("switch", { name: "Size-Calc" }).map((box) => box.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });

  it("shows the exact value in the item unit under a quantity in another unit (AC114, BR39)", () => {
    renderStep({ recipe: { description: "", items: [{ component_item_id: KA_ID, quantity: "1", unit_id: 4, use_size_calc: false }] } });

    expect(screen.getByText("= 0,001437 KG")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Satuan bahan" })).toBeTruthy();
  });

  it("shows the unit of a new RM row as text equal to its Satuan, with no select (BR51, AC113)", () => {
    renderStep({ recipe: { description: "", items: [NEW_ROW] } });

    expect(document.querySelector("[data-unit-text]")?.textContent).toBe("PCS");
    expect(screen.queryByRole("combobox", { name: "Satuan bahan" })).toBeNull();
  });

  it("shows a server SKU_TAKEN error at the SKU of the new row (AC55)", async () => {
    renderStep({
      recipe: { description: "", items: [FO_ROW, NEW_ROW] },
      serverErrors: [{ path: "recipe.items.1.new_item.sku", message: "SKU sudah dipakai item lain" }],
    });

    expect(await screen.findByText("SKU sudah dipakai item lain")).toBeTruthy();
  });

  it("shows the message of the root error at Bahan (AC110)", async () => {
    renderStep({ serverErrors: [{ path: "recipe.items", message: "Resep minimal punya 1 bahan baku" }] });

    expect(await screen.findByText("Resep minimal punya 1 bahan baku")).toBeTruthy();
  });
});

describe("states of the step Resep", () => {
  it("shows the info Alert and no line control while the status is New Launching (BR55, AC119)", () => {
    renderStep({ locked: true });

    expect(screen.getByText("Resep bisa diisi setelah status Active atau Discontinue")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tambah Bahan Baru" })).toBeNull();
    expect(screen.queryByLabelText("Keterangan")).toBeNull();
  });

  it("shows the stored lines read-only under the Alert of a locked edit (Q-F2-9)", () => {
    renderStep({ locked: true, edit: true, recipe: { description: "", items: [FO_ROW] } });

    expect(screen.getByText("Resep bisa diisi setelah status Active atau Discontinue")).toBeTruthy();
    expect((screen.getByLabelText("Kuantitas bahan") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
  });

  it("shows a loading text and no line control while the edit load runs", () => {
    renderStep({ edit: true, load: { status: "loading", onRetry: vi.fn() } });

    expect(screen.getByText("Memuat resep...")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
  });

  it("shows an Alert with Muat Ulang when the recipe cannot load, and Muat Ulang retries (DS-O05)", async () => {
    const onRetry = vi.fn();
    renderStep({ edit: true, load: { status: "error", onRetry } });

    expect(screen.getByText("Resep tidak dapat dimuat")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah Bahan" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  });

  it("shows the chain text of a RECIPE_LOOP refusal in an Alert (AC115)", () => {
    renderStep({ edit: true, recipeAlert: "Resep berputar: GOR-30 → KA-1 → GOR-30" });

    expect(screen.getByText("Resep berputar: GOR-30 → KA-1 → GOR-30")).toBeTruthy();
  });
});
