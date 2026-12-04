/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { DeleteRecipeDialog } from "@/features/production/recipe/components/delete-recipe-dialog";
import { errorAtom, notificationAtom } from "@/shared/store";

const service = vi.hoisted(() => ({
  destroy: vi.fn(),
}));

vi.mock("@/features/production/recipe/recipe.service", () => service);

const GOR_ID = "00000000-0000-4000-8000-000000000001";
const GOR = { item_id: GOR_ID, sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML" };

function renderDialog(onOpenChange = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  render(
    <QueryClientProvider client={qc}>
      <Provider store={store}>
        <DeleteRecipeDialog item={GOR} open onOpenChange={onOpenChange} />
      </Provider>
    </QueryClientProvider>,
  );
  return { store, onOpenChange };
}

describe("delete recipe dialog (AC12, DS-O06, DS-W04)", () => {
  beforeEach(() => {
    service.destroy.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("asks the question with the SKU and says the product stays", () => {
    renderDialog();

    expect(screen.getByRole("heading", { name: "Hapus resep GOR-30?" })).toBeTruthy();
    expect(screen.getByText("Semua baris bahan resep ini dihapus. Produknya tetap ada.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hapus" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
  });

  it("deletes the recipe by item id and shows the toast with the SKU", async () => {
    service.destroy.mockResolvedValueOnce({ message: "Resep dihapus" });
    const { store, onOpenChange } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(service.destroy.mock.calls).toEqual([[GOR_ID]]);
    expect(store.get(notificationAtom).message).toBe("Resep GOR-30 dihapus");
  });

  it("shows the uncertain notice and no failure toast when the answer of the delete is lost (FS12)", async () => {
    service.destroy.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch")));
    const { store, onOpenChange } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    expect(await screen.findByText("Status penghapusan belum pasti")).toBeTruthy();
    expect(store.get(errorAtom).message).toBe("");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("keeps the dialog open and shows the server message when the delete fails", async () => {
    service.destroy.mockRejectedValueOnce(new ApiClientError(403, "Anda tidak punya izin menghapus resep.", { code: "FORBIDDEN" }));
    const { store, onOpenChange } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    await waitFor(() => expect(store.get(errorAtom).message).toBe("Anda tidak punya izin menghapus resep."));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(store.get(notificationAtom).message).toBe("");
  });
});
