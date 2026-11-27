// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { itemRefreshFailureAtom } from "@/features/item/item-refresh-notice";
import { validateItemListSearch } from "@/features/item/item-search";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useActionFgItem, useActionFgItemReport, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { useActionRmItem, useActionRmItemReport, useRmItems, useRmTrashTotal } from "@/features/item/rm/use.rm";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
}));

vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch({}),
  useNavigate: () => vi.fn(),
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
  useFormFgItem: vi.fn(),
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
  useFgItem: vi.fn(),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useRmItems: vi.fn(),
  useRmTrashTotal: vi.fn(),
  useFormRmItem: vi.fn(),
  useActionRmItem: vi.fn(),
  useActionRmItemReport: vi.fn(),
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

const RM_NOTICE = "Bahan baku FO-NEW tersimpan. Data terbaru gagal dimuat.";
const FG_NOTICE = "Produk GOR-30 tersimpan. Data terbaru gagal dimuat.";
const ALL_KEYS = [
  PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.fgDelete,
  PERMISSIONS.item.rmRead, PERMISSIONS.item.rmWrite, PERMISSIONS.item.rmDelete,
];

const listActions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  permanentDelete: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: unknown) => ({ count: 0 }))),
};
const report = { exportCsv: vi.fn(async () => undefined), printPdf: vi.fn(), isPending: false };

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
  state.permissions = ALL_KEYS;
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(queryStub({ items: [], total: 0, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>);
  vi.mocked(useSizeSelector).mockReturnValue({ ...queryStub(null), options: [] } as unknown as ReturnType<typeof useSizeSelector>);
  vi.mocked(useActionFgItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useActionRmItem).mockReturnValue(listActions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionRmItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionRmItemReport>);
  vi.mocked(useRmTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useRmTrashTotal>);
});

afterEach(cleanup);

/** A list whose latest refetch failed: the rows stay on screen with the error flag set. */
function failedList(sku: string, type: "fg" | "rm") {
  const refetch = vi.fn(async () => ({ isError: false }));
  const row = itemRow({ sku, type: type === "fg" ? "FG" : "RM" });
  return {
    refetch,
    query: { ...queryStub(pageOf([row])), isError: true, refetch } as unknown,
  };
}

function renderWithNotice(type: "fg" | "rm", notice: { type: "fg" | "rm"; message: string }) {
  const store = createStore();
  store.set(itemRefreshFailureAtom, notice);
  return render(<Provider store={store}><ItemListPage type={type} /></Provider>);
}

describe("DS-M07 refresh failure after a confirmed save (RM list)", () => {
  it("shows the save notice with Muat Ulang and no generic list error, and Muat Ulang refetches", async () => {
    const { refetch, query } = failedList("FO-NEW", "rm");
    vi.mocked(useRmItems).mockReturnValue(query as unknown as ReturnType<typeof useRmItems>);
    renderWithNotice("rm", { type: "rm", message: RM_NOTICE });

    expect(screen.getByText(RM_NOTICE)).toBeTruthy();
    expect(screen.queryByText(/tidak dapat diperbarui/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    expect(refetch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(RM_NOTICE)).toBeNull());
  });

  it("does not show the FG notice on the RM list", () => {
    const { query } = failedList("FO-NEW", "rm");
    vi.mocked(useRmItems).mockReturnValue(query as unknown as ReturnType<typeof useRmItems>);
    renderWithNotice("rm", { type: "fg", message: FG_NOTICE });

    expect(screen.queryByText(FG_NOTICE)).toBeNull();
  });
});

describe("DS-M07 refresh failure after a confirmed save (FG list)", () => {
  it("shows the save notice with Muat Ulang and no generic list error, and Muat Ulang refetches", async () => {
    const { refetch, query } = failedList("GOR-30", "fg");
    vi.mocked(useFgItems).mockReturnValue(query as unknown as ReturnType<typeof useFgItems>);
    renderWithNotice("fg", { type: "fg", message: FG_NOTICE });

    expect(screen.getByText(FG_NOTICE)).toBeTruthy();
    expect(screen.queryByText(/tidak dapat diperbarui/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));

    expect(refetch).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText(FG_NOTICE)).toBeNull());
  });
});
