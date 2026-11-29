// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useActionFgItem, useActionFgItemReport, useFgItems, useFgTrashTotal } from "@/features/item/fg/use.fg";
import { useActionRmItem, useActionRmItemReport, useRmItems, useRmTrashTotal } from "@/features/item/rm/use.rm";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

// `Link` renders a plain anchor with the same `href` the router would build.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }),
}));
vi.mock("@/features/item/fg/use.fg", () => ({
  useActionFgPlanPurchase: () => ({ bulkPlanPurchase: { mutateAsync: vi.fn(), isPending: false } }),
  useFgItems: vi.fn(),
  useFgTrashTotal: vi.fn(),
  useActionFgItem: vi.fn(),
  useActionFgItemReport: vi.fn(),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useRmItems: vi.fn(),
  useRmTrashTotal: vi.fn(),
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

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 0 }))),
  bulkOthers: mutationStub(vi.fn(async (_body: { ids: string[]; is_others: boolean }) => ({ count: 0 }))),
};

function mockLists() {
  vi.mocked(useFgItems).mockReturnValue(queryStub(pageOf([itemRow()])) as unknown as ReturnType<typeof useFgItems>);
  vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
  vi.mocked(useFgTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useFgTrashTotal>);
  vi.mocked(useRmTrashTotal).mockReturnValue(queryStub(pageOf([], 0)) as unknown as ReturnType<typeof useRmTrashTotal>);
  const report = { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false };
  vi.mocked(useActionFgItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionFgItem>);
  vi.mocked(useActionRmItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionFgItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionFgItemReport>);
  vi.mocked(useActionRmItemReport).mockReturnValue(report as unknown as ReturnType<typeof useActionRmItemReport>);
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: [], total: 0, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: [] } as unknown as ReturnType<typeof useSizeSelector>,
  );
}

/** Opens the "Lainnya" menu, where the Import action sits under "Kelola Data". */
function openManageMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Lainnya" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {};
  mockLists();
});

afterEach(cleanup);

describe("AC21a Import link on the item list (BR14)", () => {
  it("shows the Import link to /item/rm/import for a user with item:rm:read only", () => {
    state.permissions = [PERMISSIONS.item.rmRead];
    render(<ItemListPage type="rm" />);
    openManageMenu();

    const link = screen.getByRole("link", { name: "Import" });
    expect(link.getAttribute("href")).toBe("/item/rm/import");
  });

  it("hides the Import link on the RM list for a user without item:rm:read", () => {
    state.permissions = [];
    render(<ItemListPage type="rm" />);
    openManageMenu();

    expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
  });

  it("shows the Import link to /item/fg/import for a user with item:fg:read only", () => {
    state.permissions = [PERMISSIONS.item.fgRead];
    render(<ItemListPage type="fg" />);
    openManageMenu();

    const link = screen.getByRole("link", { name: "Import" });
    expect(link.getAttribute("href")).toBe("/item/fg/import");
  });
});
