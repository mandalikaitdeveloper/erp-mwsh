// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderForm } from "@/features/item/fg/builder/components/fg-builder-form";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useFgBuilderRecipe, useFormFgItem } from "@/features/item/fg/use.fg";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, itemRow, mutationStub, queryStub } from "../../fixtures";

const GROUP_A = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";
const GROUP_B = "1c2d3e4f-5061-4b72-9c83-a4b5c6d7e8f9";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  permissions: [] as string[],
  refetchGroup: vi.fn(),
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
vi.mock("@/features/item/fg/use.fg", () => ({ useFormFgItem: vi.fn(), useFgBuilderRecipe: vi.fn() }));
vi.mock("@/features/item/category/use-item-categories", () => ({ useItemCategories: vi.fn() }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: vi.fn() }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: vi.fn() }));
vi.mock("@/features/forecast/settings/use.settings", () => ({
  useGroups: () => ({
    data: {
      items: [
        { id: GROUP_A, name: "Gorgeous", version: 4, member_count: 2 },
        { id: GROUP_B, name: "Velvet", version: 9, member_count: 1 },
      ],
      total: 2, page: 1, take: 25, query: {},
    },
    isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
  }),
  useGroup: (id: string | undefined) => ({
    data: id ? { id, name: id === GROUP_A ? "Gorgeous" : "Velvet", version: id === GROUP_A ? 4 : 9, members: [], totals: { edar: 0, acuan: 0 } } : undefined,
    isLoading: false, isError: false, isFetching: false, refetch: state.refetchGroup,
  }),
}));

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
  state.create.mockResolvedValue(itemRow({ sku: "NEW-FG-1", version: 1 }));
  state.update.mockResolvedValue(itemRow({ version: 4 }));
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(state.create),
    update: mutationStub(state.update),
    reload: vi.fn(),
    refreshAfterSave: async () => true,
  } as unknown as ReturnType<typeof useFormFgItem>);
  vi.mocked(useFgBuilderRecipe).mockReturnValue(
    { data: undefined, isError: false, refetch: vi.fn() } as unknown as ReturnType<typeof useFgBuilderRecipe>,
  );
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: [{ id: 1, slug: "pcs", name: "PCS" }], total: 1, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: [{ value: "30", label: "30 ml" }] } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(() => {
  cleanup();
});

const FORECAST_KEYS = [PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage];

function currentStep() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return list.querySelector('[aria-current="step"]')?.textContent?.replace(/^\d+/, "");
}

function stepNames() {
  const list = screen.getByRole("list", { name: "Langkah pembuatan produk" });
  return Array.from(list.querySelectorAll("li")).map((li) => li.textContent?.replace(/^\d+/, ""));
}

async function goNext(stepName: string) {
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await waitFor(() => expect(currentStep()).toBe(stepName));
}

function renderEdit(item = itemRow({ id: GOR_ID, version: 3 })) {
  render(<FgBuilderForm item={item} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
}

async function saveFromTinjau() {
  fireEvent.click(screen.getByRole("button", { name: "Tinjau" }));
  await screen.findByRole("region", { name: "Tinjau" });
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

describe("FG Builder step Forecast without the forecast keys (AC17)", () => {
  it("has no Forecast step and the save sends no forecast field", async () => {
    renderEdit();
    expect(stepNames()).not.toContain("Forecast");
    await goNext("Detail");
    await goNext("Pembelian");
    await saveFromTinjau();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    const body = state.update.mock.calls[0]?.[0].body;
    expect(body).not.toHaveProperty("forecast");
    expect(body).not.toHaveProperty("forecast_change");
    expect(body).not.toHaveProperty("z_value");
    expect(body).not.toHaveProperty("lead_time");
    expect(body).not.toHaveProperty("safety_percentage");
  });

  it("needs both keys: forecast:read alone does not show the step", () => {
    state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.forecast.read];
    renderEdit();
    expect(stepNames()).not.toContain("Forecast");
  });
});

describe("FG Builder step Forecast with the forecast keys (BR12)", () => {
  beforeEach(() => {
    state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, ...FORECAST_KEYS];
  });

  it("shows the step after Detail with the defaults 1,65 / 30 / 0 and no group (AC19b)", async () => {
    renderEdit();
    expect(stepNames()).toEqual(["Identitas", "Detail", "Forecast", "Pembelian", "Tinjau"]);
    await goNext("Detail");
    await goNext("Forecast");

    const step = screen.getByRole("region", { name: "Forecast" });
    expect((within(step).getByLabelText("Z value") as HTMLInputElement).value).toBe("1,65");
    expect((within(step).getByLabelText("Lead time (hari)") as HTMLInputElement).value).toBe("30");
    expect((within(step).getByLabelText("Safety %") as HTMLInputElement).value).toBe("0");
    expect(within(step).getByRole("combobox", { name: "Grup Forecast" }).textContent).toContain("Tanpa grup");
  });

  it("sends the defaults and no group change on a save that leaves the step alone (AC19b)", async () => {
    renderEdit();
    await goNext("Detail");
    await goNext("Forecast");
    await goNext("Pembelian");
    await saveFromTinjau();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    const body = state.update.mock.calls[0]?.[0].body;
    expect(body).toMatchObject({ z_value: 1.65, lead_time: 30, safety_percentage: 0 });
    expect(body).not.toHaveProperty("forecast_change");
  });

  it("sends the edited parameters as numbers", async () => {
    renderEdit();
    await goNext("Detail");
    await goNext("Forecast");
    fireEvent.change(screen.getByLabelText("Z value"), { target: { value: "2,1" } });
    fireEvent.change(screen.getByLabelText("Lead time (hari)"), { target: { value: "14" } });
    fireEvent.change(screen.getByLabelText("Safety %"), { target: { value: "12,5" } });
    await goNext("Pembelian");
    await saveFromTinjau();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0]?.[0].body).toMatchObject({ z_value: 2.1, lead_time: 14, safety_percentage: 12.5 });
  });

  it("blocks Lanjut on an invalid value and shows the shared message", async () => {
    renderEdit();
    await goNext("Detail");
    await goNext("Forecast");
    fireEvent.change(screen.getByLabelText("Lead time (hari)"), { target: { value: "1,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));

    expect(await screen.findByText("Lead time harus bilangan bulat")).toBeTruthy();
    expect(currentStep()).toBe("Forecast");
  });

  it("sends the group change from the picker with the version of the group list (AC16)", async () => {
    renderEdit(itemRow({ id: GOR_ID, version: 3, forecast: { group: null, z_value: 1.65, lead_time: 30, safety_percentage: 0 } }));
    await goNext("Detail");
    await goNext("Forecast");
    fireEvent.click(screen.getByRole("combobox", { name: "Grup Forecast" }));
    fireEvent.click(await screen.findByRole("option", { name: /Velvet/ }));
    await goNext("Pembelian");
    await saveFromTinjau();

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0]?.[0].body.forecast_change).toEqual({
      current: null,
      next: { id: GROUP_B, version: 9, role: null },
    });
  });

  it("shows the forecast values in Tinjau", async () => {
    renderEdit(itemRow({
      id: GOR_ID, version: 3,
      forecast: { group: { id: GROUP_A, name: "Gorgeous", role: "MAIN_BOTTLE" }, z_value: 1.96, lead_time: 21, safety_percentage: 15 },
    }));
    await goNext("Detail");
    await goNext("Forecast");
    await goNext("Pembelian");
    fireEvent.click(screen.getByRole("button", { name: "Tinjau" }));

    const review = await screen.findByRole("region", { name: "Tinjau" });
    expect(within(review).getByText("Gorgeous")).toBeTruthy();
    expect(within(review).getByText("1,96")).toBeTruthy();
    expect(within(review).getByText("21")).toBeTruthy();
    expect(within(review).getByText("15")).toBeTruthy();
  });

  it("maps a 409 of the group to the group field and opens the step (AC16)", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Versi grup berubah", { code: "CONFLICT" }));
    renderEdit();
    await goNext("Detail");
    await goNext("Forecast");
    await goNext("Pembelian");
    await saveFromTinjau();

    expect(await screen.findByText("Grup forecast berubah. Muat ulang lalu coba lagi.")).toBeTruthy();
    expect(currentStep()).toBe("Forecast");
    expect(screen.queryByText("Item belum tersimpan. Periksa isian lalu coba lagi.")).toBeNull();
  });

  it("maps a 422 of the edit parameters to its field", async () => {
    state.update.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      code: "VALIDATION_ERROR",
      details: [{ path: "lead_time", message: "Lead time tidak boleh negatif" }],
    }));
    renderEdit();
    await goNext("Detail");
    await goNext("Forecast");
    await goNext("Pembelian");
    await saveFromTinjau();

    expect(await screen.findByText("Lead time tidak boleh negatif")).toBeTruthy();
    expect(currentStep()).toBe("Forecast");
  });
});
