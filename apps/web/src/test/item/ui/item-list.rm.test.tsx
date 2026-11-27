// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ItemListPage } from "@/features/item/components/item-list-page";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useActionRmItem, useActionRmItemReport, useRmItems } from "@/features/item/rm/use.rm";
import { validateItemListSearch } from "@/features/item/item-search";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, itemRow, mutationStub, pageOf, queryStub } from "../fixtures";

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
}));

// The router returns the search after the route's validateSearch, so the mock does the same.
vi.mock("@tanstack/react-router", () => ({
  useSearch: () => validateItemListSearch(state.search),
  useNavigate: () => state.navigate,
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock("@/features/auth/use.permissions", () => ({
  usePermissions: () => ({
    has: (key: string) => state.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => state.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => state.permissions.includes(key)),
  }),
}));
vi.mock("@/features/item/rm/use.rm", () => ({
  useRmItems: vi.fn(),
  useActionRmItem: vi.fn(),
  useActionRmItemReport: vi.fn(),
}));
vi.mock("@/features/item/category/use-item-categories", () => ({
  useItemCategories: vi.fn(),
}));

const RM_ID = "9c8b7a6f-5e4d-4c3b-8a29-1f0e9d8c7b6a";
const BOTOL = "BOTOL KACA 30 ML";

const rmRow = () => itemRow({
  id: RM_ID,
  sku: "BTL-30",
  type: "RM",
  name: BOTOL,
  category: { id: 2, slug: "botol", name: "Botol" },
  unit: "PCS",
  size: null,
  gender: null,
  min_stock: 12,
  is_others: true,
});

const actions = {
  trash: mutationStub(vi.fn(async (_id: string) => ({}))),
  restore: mutationStub(vi.fn(async (_id: string) => ({}))),
  cleanTrash: mutationStub(vi.fn(async () => ({ count: 0 }))),
  bulkStatus: mutationStub(vi.fn(async (_body: { ids: string[]; status: string }) => ({ count: 0 }))),
};

function renderRm() {
  return render(<ItemListPage type="rm" />);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.search = {};
  state.permissions = [PERMISSIONS.item.rmRead, PERMISSIONS.item.rmDelete];
  vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([rmRow()])) as unknown as ReturnType<typeof useRmItems>);
  vi.mocked(useActionRmItem).mockReturnValue(actions as unknown as ReturnType<typeof useActionRmItem>);
  vi.mocked(useActionRmItemReport).mockReturnValue(
    { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: false } as unknown as ReturnType<typeof useActionRmItemReport>,
  );
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
});

afterEach(cleanup);

describe("AC9 RM list rows (BR8)", () => {
  it("renders the RM fields of a row with its new category name", () => {
    renderRm();

    expect(useRmItems).toHaveBeenCalledWith({ view: "main", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    const row = screen.getByText("BTL-30").closest("tr") as HTMLElement;
    expect(within(row).getByText(BOTOL)).toBeTruthy();
    expect(within(row).getByText("Botol")).toBeTruthy();
    expect(within(row).getByText("PCS")).toBeTruthy();
    expect(within(row).getByText("12")).toBeTruthy();
    expect(within(row).getByText("Ya")).toBeTruthy();
    expect(within(row).getByText("Active")).toBeTruthy();
  });

  it("moves an RM item to Trash after the confirm dialog", async () => {
    renderRm();

    fireEvent.pointerDown(screen.getByRole("button", { name: `Pilih Aksi untuk ${BOTOL}` }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(actions.trash.mutateAsync).toHaveBeenCalledWith(RM_ID);
  });
});

describe("empty states (DS-W05)", () => {
  it("shows the RM empty headline and description", () => {
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(screen.getByRole("heading", { name: "Belum Ada Bahan Baku" })).toBeTruthy();
    expect(screen.getByText("Tambah item atau import CSV untuk mulai.")).toBeTruthy();
  });

  it("shows the RM Sampah empty headline without an action", () => {
    state.search = { view: "trash" };
    vi.mocked(useRmItems).mockReturnValue(queryStub(pageOf([])) as unknown as ReturnType<typeof useRmItems>);
    renderRm();

    expect(screen.getByRole("heading", { name: "Sampah Bahan Baku Kosong" })).toBeTruthy();
    expect(screen.getByText("Item yang dihapus muncul di sini.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kosongkan Sampah" })).toBeNull();
  });
});
