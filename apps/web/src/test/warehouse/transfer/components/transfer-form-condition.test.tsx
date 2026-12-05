/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { ApiClientError } from "@/lib/api";
import { TransferForm } from "@/features/warehouse/transfer/components/transfer-form";

const ITEM_ID = "00000000-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  itemQueries: [] as Array<{ entity_type: string; stock_condition?: string; source_warehouse_slug: string }>,
  destinationOptions: [{ slug: "wh-b", name: "Gudang B", type: ["FINISH_GOODS"], route: "SUPPLY" }] as Array<{ slug: string; name: string; type: string[]; route?: "SUPPLY" | "REVERSE" }>,
}));
const navigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-query", async (original) => ({ ...await original<typeof import("@tanstack/react-query")>(), useQueryClient: () => ({ invalidateQueries: vi.fn(), query: vi.fn() }) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: (title: string) => { document.title = title; } }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useFormTransferCreate: () => ({ submit: async (body: unknown) => ({ sent: true, response: await mocks.create(body) }), status: "idle", isSaving: false, canResend: true, resend: vi.fn(), checkData: vi.fn(), acknowledge: vi.fn() }),
  useFormTransferEdit: () => ({ submit: vi.fn(), status: "idle", isSaving: false, canResend: true, resend: vi.fn(), checkData: vi.fn(), acknowledge: vi.fn() }),
  useTransferItemOptions: (query?: { entity_type: string; stock_condition?: string; source_warehouse_slug: string }) => {
    if (!query) return { data: undefined, isPending: false, isError: false, refetch: vi.fn() };
    mocks.itemQueries.push(query);
    // The server sends qty fields of the condition the query names (S7e). GOOD keeps the good_* fields too.
    const sisa = query.stock_condition === "REJECT" ? 3 : query.stock_condition === "RETURN" ? 2 : 7;
    return { data: [{ item_id: ITEM_ID, sku: "GOR-30", name: "GORGEOUS 30ML", good_qty: 7, good_reserved_qty: 0, good_available_qty: 7, qty: sisa, reserved_qty: 0, available_qty: sisa }], isPending: false, isError: false, refetch: vi.fn() };
  },
  useTransferWarehouses: (query?: { purpose: string }) => {
    if (!query) return { data: [], isError: false, isPending: true, refetch: vi.fn() };
    const data = query.purpose === "destination" ? mocks.destinationOptions : [{ slug: "wh-a", name: "Gudang A", type: ["FINISH_GOODS"] }];
    return { data, isError: false, isPending: false, refetch: vi.fn() };
  },
  useActionTransferSubmit: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useActionTransferSubmitCreated: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => {
  cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals();
  mocks.itemQueries = [];
  mocks.destinationOptions = [{ slug: "wh-b", name: "Gudang B", type: ["FINISH_GOODS"], route: "SUPPLY" }];
});

function renderForm() {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferWrite], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferForm sourceWarehouse="wh-a" /></Provider>);
}

async function chooseEntity(label: "Finish Good" | "Raw Material") {
  fireEvent.click(screen.getByRole("combobox", { name: "Jenis barang" }));
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

async function chooseDestination(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Gudang tujuan" }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

async function openItemsStep(label: "Finish Good" | "Raw Material" = "Finish Good", destination = "Gudang B") {
  renderForm();
  await chooseEntity(label);
  await chooseDestination(destination);
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await screen.findByRole("button", { name: "Tambah Barang" });
}

async function addItemLine() {
  fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
  fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
}

async function chooseCondition(label: "Good" | "Reject" | "Return") {
  fireEvent.click(screen.getByRole("combobox", { name: "Kondisi" }));
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("TransferForm step Barang, condition per line (BR71, AC137, AC138, AC143)", () => {
  it("offers Good, Reject, and Return in a select on an FG document", async () => {
    await openItemsStep("Finish Good");
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Kondisi" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Good", "Reject", "Return"]);
  });

  it("shows a fixed Good on an RM document", async () => {
    await openItemsStep("Raw Material");
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    expect(screen.queryByRole("combobox", { name: "Kondisi" })).toBeNull();
    expect(screen.getByText("Good")).toBeDefined();
  });

  it("sends the condition to the item picker and shows Tersedia for Good and Sisa for Reject and Return", async () => {
    await openItemsStep("Finish Good");
    await addItemLine();
    expect(screen.getByText(/Tersedia:/).textContent).toBe("Tersedia: 7");
    expect(mocks.itemQueries.some((query) => query.entity_type === "FG" && query.stock_condition === "GOOD")).toBe(true);

    await chooseCondition("Reject");
    await waitFor(() => expect(mocks.itemQueries.some((query) => query.stock_condition === "REJECT")).toBe(true));
    // A new condition clears the item: the stock of the old condition does not apply.
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    expect(screen.getByText(/Sisa:/).textContent).toBe("Sisa: 3");
    expect(screen.queryByText(/Tersedia:/)).toBeNull();

    await chooseCondition("Return");
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    expect(screen.getByText(/Sisa:/).textContent).toBe("Sisa: 2");
    expect(mocks.itemQueries.some((query) => query.stock_condition === "RETURN")).toBe(true);
  });

  it("sends one line per item and condition", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-a", version: 1 });
    await openItemsStep("Finish Good");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    const pickers = screen.getAllByRole("combobox", { name: "Barang" });
    fireEvent.click(pickers[1]!);
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    fireEvent.click(screen.getAllByRole("combobox", { name: "Kondisi" })[1]!);
    fireEvent.click(await screen.findByRole("option", { name: "Reject" }));
    fireEvent.click(screen.getAllByRole("combobox", { name: "Barang" })[1]!);
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({
      items: [{ item_id: ITEM_ID, stock_condition: "GOOD", qty: 1 }, { item_id: ITEM_ID, stock_condition: "REJECT", qty: 1 }],
    });
  });

  it("shows the hint for a REVERSE destination and refuses a Good line for it", async () => {
    mocks.destinationOptions = [{ slug: "wh-rm", name: "Gudang RM", type: ["RAW_MATERIAL"], route: "REVERSE" }];
    await openItemsStep("Finish Good", "Gudang RM");
    expect(screen.queryByText("Hanya Reject/Return")).toBeNull();
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    // The message sits on the field "Gudang tujuan" (ui.md S7e Messages), so the form returns to the step that shows it.
    expect(await screen.findByText("Gudang tujuan tidak dipasok dari gudang asal")).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Gudang tujuan" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Tambah Barang" })).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();

    // The refusal does not lock step 1: the user goes back to the lines to fix them.
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await screen.findByRole("button", { name: "Tambah Barang" });
    expect(screen.getByRole("combobox", { name: "Kondisi" })).toBeDefined();
    await chooseCondition("Reject");
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    await waitFor(() => expect(screen.queryByText("Gudang tujuan tidak dipasok dari gudang asal")).toBeNull());
    expect(await screen.findByRole("heading", { name: "Ringkasan" })).toBeDefined();
  });

  it("shows the REVERSE hint under the destination field", async () => {
    mocks.destinationOptions = [{ slug: "wh-rm", name: "Gudang RM", type: ["RAW_MATERIAL"], route: "REVERSE" }];
    renderForm();
    await chooseEntity("Finish Good");
    await chooseDestination("Gudang RM");
    expect(screen.getByText("Hanya Reject/Return")).toBeDefined();
  });

  it("shows Kondisi ini tidak bisa ditransfer for a 400 STOCK_CONDITION_INVALID", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Kondisi HOLD tidak berlaku untuk FG", { code: "STOCK_CONDITION_INVALID" }));
    await openItemsStep("Finish Good");
    await addItemLine();
    await chooseCondition("Reject");
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    expect(await screen.findByText("Kondisi ini tidak bisa ditransfer")).toBeDefined();
  });

  it.each([
    ["Reject", "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal"],
    ["Good", "Gudang tujuan tidak dipasok dari gudang asal"],
  ] as const)("shows the BR71 route message of a %s line on Gudang tujuan for a 400 STOCK_TRANSFER_ROUTE_INVALID (AC143)", async (condition, message) => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Rute transfer tidak valid", { code: "STOCK_TRANSFER_ROUTE_INVALID" }));
    await openItemsStep("Finish Good");
    await addItemLine();
    if (condition !== "Good") await chooseCondition(condition);
    fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
    fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    expect(await screen.findByText(message)).toBeDefined();
    expect(screen.getByRole("combobox", { name: "Gudang tujuan" })).toBeDefined();
  });

  it("maps a HOLD validation detail to the condition field", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { details: [{ path: ["items", 0, "stock_condition"], message: "Kondisi ini tidak bisa ditransfer" }] }));
    await openItemsStep("Finish Good");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    expect(await screen.findByText("Kondisi ini tidak bisa ditransfer")).toBeDefined();
  });
});
