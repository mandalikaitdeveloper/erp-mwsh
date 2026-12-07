// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderForm } from "@/features/item/fg/builder/components/fg-builder-form";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useFormFgItem } from "@/features/item/fg/use.fg";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, itemRow, mutationStub, queryStub } from "../../fixtures";

const state = vi.hoisted(() => ({
  update: vi.fn(),
  permissions: [] as string[],
}));

vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../../fixtures")).itemUnitConversionFieldStub);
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
vi.mock("@/features/item/fg/use.fg", () => ({ useFormFgItem: vi.fn() }));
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
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(vi.fn()),
    update: mutationStub(state.update),
    reload: vi.fn(),
    refreshAfterSave: async () => true,
  } as unknown as ReturnType<typeof useFormFgItem>);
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
