// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FgBuilderForm } from "@/features/item/fg/builder/components/fg-builder-form";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useFgBuilderRecipe, useFormFgItem } from "@/features/item/fg/use.fg";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { PERMISSIONS } from "@/shared/permissions";
import { CATEGORIES, GOR_ID, itemRow, mutationStub, queryStub } from "../../fixtures";

const state = vi.hoisted(() => ({ permissions: [] as string[] }));
const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";

vi.mock("@/features/item/components/item-unit-conversion-field", async () => (await import("../../fixtures")).itemUnitConversionFieldStub);
vi.mock("@/features/forecast/settings/use.settings", async () => (await import("../../fixtures")).forecastSettingsStub);
vi.mock("@tanstack/react-router", () => ({
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  useNavigate: () => vi.fn(),
  // reason: the real Link needs a router context; the test checks only the target URL.
  Link: ({ to, params, children }: { to: string; params: { id: string }; children: ReactNode }) => (
    <a href={to.replace("$id", params.id)}>{children}</a>
  ),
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

const UNITS = [{ id: 1, slug: "pcs", name: "PCS" }];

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
  vi.mocked(useFormFgItem).mockReturnValue({
    create: mutationStub(vi.fn()),
    update: mutationStub(vi.fn()),
    reload: vi.fn(),
    refreshAfterSave: async () => true,
  } as unknown as ReturnType<typeof useFormFgItem>);
  vi.mocked(useFgBuilderRecipe).mockReturnValue(
    { data: undefined, isError: false, refetch: vi.fn() } as unknown as ReturnType<typeof useFgBuilderRecipe>,
  );
  vi.mocked(useItemCategories).mockReturnValue(queryStub(CATEGORIES) as unknown as ReturnType<typeof useItemCategories>);
  vi.mocked(useUnitSelector).mockReturnValue(
    queryStub({ items: UNITS, total: UNITS.length, page: 1, take: 100, query: {} }) as unknown as ReturnType<typeof useUnitSelector>,
  );
  vi.mocked(useSizeSelector).mockReturnValue(
    { ...queryStub(null), options: [{ value: "30", label: "30 ml" }] } as unknown as ReturnType<typeof useSizeSelector>,
  );
});

afterEach(() => cleanup());

function renderEdit(prodevProjection?: { id: string; name: string } | null) {
  const item = itemRow({ id: GOR_ID, version: 3, ...(prodevProjection === undefined ? {} : { prodev_projection: prodevProjection }) });
  render(<FgBuilderForm item={item} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);
}

// ui.md → Other modules: FG Builder (edit) note "Dikelola Prodev: <Projection>" (BR14, AC20, N12).
describe("FG Builder note 'Dikelola Prodev' (S9a)", () => {
  it("shows the Projection name of an item that an OPEN Projection manages, and links it with prodev:read", () => {
    state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.prodev.read];

    renderEdit({ id: PROJECTION_ID, name: "MAGNETISM" });

    expect(screen.getByText(/Dikelola Prodev:/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "MAGNETISM" });
    expect(link.getAttribute("href")).toBe(`/prodev/${PROJECTION_ID}`);
  });

  it("shows the Projection name as plain text without prodev:read", () => {
    renderEdit({ id: PROJECTION_ID, name: "MAGNETISM" });

    expect(screen.getByText(/Dikelola Prodev: MAGNETISM/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "MAGNETISM" })).toBeNull();
  });

  it("shows no note for an item that no Projection manages", () => {
    state.permissions = [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.prodev.read];

    renderEdit(null);
    expect(screen.queryByText(/Dikelola Prodev/)).toBeNull();
    cleanup();
    renderEdit();
    expect(screen.queryByText(/Dikelola Prodev/)).toBeNull();
  });

  it("shows no note while the panel creates an item", () => {
    render(<FgBuilderForm item={null} onClose={vi.fn()} onSavedRefreshFailed={vi.fn()} />);

    expect(screen.queryByText(/Dikelola Prodev/)).toBeNull();
  });
});
