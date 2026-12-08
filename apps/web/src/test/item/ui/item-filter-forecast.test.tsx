/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemFilterRow } from "@/features/item/components/item-filter-row";
import type { ItemListType } from "@/features/item/components/item-labels";
import { useItemListState } from "@/features/item/components/item-list-state";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { validateItemListSearch } from "@/features/item/item-search";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, READABLE_SUPPLIERS, queryStub } from "../fixtures";

const GROUP_A = "0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8";
const GROUP_B = "1c2d3e4f-5061-4b72-9c83-a4b5c6d7e8f9";
const GROUP_FAR = "2d3e4f50-6172-4c83-8d94-b5c6d7e8f9a0";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
  groups: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/forecast/settings/use.settings", () => ({
  useGroups: (params: unknown) => state.groups(params),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({ useItemCategories: vi.fn() }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: vi.fn() }));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: vi.fn() }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({ useReadableSupplierOptions: vi.fn() }));

function FilterHarness({ type }: { type: ItemListType }) {
  const listState = useItemListState(type);
  return <ItemFilterRow state={listState} type={type} />;
}

function nextSearchOf(prev: Record<string, unknown>): Record<string, unknown> {
  const call = state.navigate.mock.calls[0]?.[0] as { search: (value: Record<string, unknown>) => Record<string, unknown> };
  return call.search(prev);
}

async function pick(comboboxName: string, optionName: string) {
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("combobox", { name: comboboxName }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(`^${optionName}`) }));
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() { /* no layout in jsdom */ }
    unobserve() { /* no layout in jsdom */ }
    disconnect() { /* no layout in jsdom */ }
  });
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  state.search = {};
  state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.forecast.read];
  state.groups.mockReturnValue({
    data: {
      items: [{ id: GROUP_A, name: "Gorgeous", version: 4, member_count: 2 }, { id: GROUP_B, name: "Velvet", version: 9, member_count: 1 }],
      total: 2, page: 1, take: 100, query: {},
    },
    isLoading: false, isError: false,
  });
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: [{ id: 1, slug: "pcs", name: "PCS" }], total: 1, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue({ ...queryStub(null), options: [] } as unknown as ReturnType<typeof useSizeSelector>);
  vi.mocked(useReadableSupplierOptions).mockReturnValue({
    suppliers: READABLE_SUPPLIERS, isLoading: false, isError: false,
  } as unknown as ReturnType<typeof useReadableSupplierOptions>);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("filter Grup Forecast of the FG list (BR12, AC16)", () => {
  it("writes the picked group to the URL in one navigation and opens page 1", async () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    await pick("Grup Forecast", "Velvet");
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(state.navigate).toHaveBeenCalledTimes(1);
    expect(nextSearchOf({ view: "main", page: 3 })).toMatchObject({ page: 1, forecast_group_id: GROUP_B });
  });

  it("offers Tanpa grup and writes none", async () => {
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    await pick("Grup Forecast", "Tanpa grup");
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(nextSearchOf({})).toMatchObject({ forecast_group_id: "none" });
  });

  it("finds a group beyond the first page by search and writes it", async () => {
    state.groups.mockImplementation((params: { search?: string }) => ({
      data: params.search === "Zebra"
        ? { items: [{ id: GROUP_FAR, name: "Zebra", version: 2, member_count: 3 }], total: 1, page: 1, take: 25, query: {} }
        : { items: [{ id: GROUP_A, name: "Gorgeous", version: 4, member_count: 2 }], total: 60, page: 1, take: 25, query: {} },
      isLoading: false, isError: false, isFetching: false,
    }));
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Grup Forecast" }));
    expect(screen.queryByRole("option", { name: /^Zebra/ })).toBeNull();
    fireEvent.change(await screen.findByPlaceholderText("Cari..."), { target: { value: "Zebra" } });
    await waitFor(() => expect(state.groups).toHaveBeenCalledWith(expect.objectContaining({ search: "Zebra", page: 1 })));
    fireEvent.click(await screen.findByRole("option", { name: /^Zebra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));

    expect(nextSearchOf({})).toMatchObject({ forecast_group_id: GROUP_FAR });
  });

  it("pages the group options with Berikutnya", async () => {
    state.groups.mockImplementation((params: { page?: number }) => ({
      data: { items: [{ id: GROUP_A, name: "Gorgeous", version: 4, member_count: 2 }], total: 60, page: params.page ?? 1, take: 25, query: {} },
      isLoading: false, isError: false, isFetching: false,
    }));
    render(<FilterHarness type="fg" />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("combobox", { name: "Grup Forecast" }));
    fireEvent.click(await screen.findByRole("button", { name: "Berikutnya" }));

    expect(state.groups).toHaveBeenCalledWith(expect.objectContaining({ page: 2, take: 25 }));
  });

  it("is not on the RM list", () => {
    render(<FilterHarness type="rm" />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    expect(screen.queryByRole("combobox", { name: "Grup Forecast" })).toBeNull();
  });

  it("is hidden without forecast:read, because the group list needs it", () => {
    state.permissions = [PERMISSIONS.item.fgRead];
    render(<FilterHarness type="fg" />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));

    expect(screen.queryByRole("combobox", { name: "Grup Forecast" })).toBeNull();
    expect(state.groups).not.toHaveBeenCalled();
  });
});
