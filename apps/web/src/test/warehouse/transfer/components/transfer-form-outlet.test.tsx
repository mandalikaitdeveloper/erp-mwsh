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

type DestinationOption = { slug: string; name: string; type: string[]; route?: "SUPPLY" | "REVERSE" | "OUTLET" };
const WAREHOUSE_B: DestinationOption = { slug: "wh-b", name: "Gudang B", type: ["FINISH_GOODS"], route: "SUPPLY" };
const OUTLET_TP: DestinationOption = { slug: "otl-tp", name: "Tunjungan Plaza", type: [], route: "OUTLET" };

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  itemQueries: [] as Array<{ entity_type: string; stock_condition?: string; source_warehouse_slug: string }>,
  destinationOptions: [] as DestinationOption[],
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
  mocks.destinationOptions = [WAREHOUSE_B, OUTLET_TP];
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); mocks.itemQueries = []; mocks.destinationOptions = []; });

function renderForm(transfer?: Parameters<typeof TransferForm>[0]["transfer"]) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferWrite], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferForm sourceWarehouse="wh-a" transfer={transfer} /></Provider>);
}

async function chooseEntity(label: "Finish Good" | "Raw Material") {
  fireEvent.click(screen.getByRole("combobox", { name: "Jenis barang" }));
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

async function chooseDestination(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
}

async function openItemsStep(destination: string) {
  renderForm();
  await chooseEntity("Finish Good");
  await chooseDestination(destination);
  fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
  await screen.findByRole("button", { name: "Tambah Barang" });
}

async function addItemLine() {
  fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Barang" }));
  fireEvent.click(await screen.findByRole("option", { name: /GORGEOUS 30ML/ }));
  fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah" }), { target: { value: "2" } });
}

describe("TransferForm destination 'Tujuan' with an outlet (BR77, AC146, AC148)", () => {
  it("groups the options under 'Gudang' and 'Outlet' on an FG document", async () => {
    renderForm();
    await chooseEntity("Finish Good");
    fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
    expect(await screen.findByRole("option", { name: /Tunjungan Plaza/ })).toBeDefined();
    expect(screen.getByText("Gudang")).toBeDefined();
    expect(screen.getByText("Outlet")).toBeDefined();
    expect(screen.getByRole("option", { name: /Gudang B/ })).toBeDefined();
  });

  it("offers no outlet on an RM document: an outlet takes FG items only", async () => {
    renderForm();
    await chooseEntity("Raw Material");
    fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
    expect(await screen.findByRole("option", { name: /Gudang B/ })).toBeDefined();
    expect(screen.queryByRole("option", { name: /Tunjungan Plaza/ })).toBeNull();
    expect(screen.queryByText("Outlet")).toBeNull();
  });

  it("fixes every line to Good: no condition select, the item picker asks for GOOD", async () => {
    await openItemsStep("Tunjungan Plaza");
    await addItemLine();
    expect(screen.queryByRole("combobox", { name: "Kondisi" })).toBeNull();
    expect(screen.getByText("Good")).toBeDefined();
    expect(mocks.itemQueries.every((query) => query.stock_condition === "GOOD")).toBe(true);
  });

  it("sends destination_outlet_slug, not destination_warehouse_slug, with Good lines (AC146)", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-1", version: 1 });
    await openItemsStep("Tunjungan Plaza");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const body = mocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toMatchObject({ entity_type: "FG", source_warehouse_slug: "wh-a", destination_outlet_slug: "otl-tp", items: [{ item_id: ITEM_ID, qty: 2, stock_condition: "GOOD" }] });
    expect(body).not.toHaveProperty("destination_warehouse_slug");
  });

  it("keeps sending destination_warehouse_slug for a Gudang destination", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-1", version: 1 });
    await openItemsStep("Gudang B");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const body = mocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toMatchObject({ destination_warehouse_slug: "wh-b" });
    expect(body).not.toHaveProperty("destination_outlet_slug");
  });

  it("shows 'Gudang ini tidak memasok outlet terpilih' on Tujuan when the server refuses the route (AC148)", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Gudang tujuan tidak dipasok dari gudang asal", { code: "STOCK_TRANSFER_ROUTE_INVALID" }));
    await openItemsStep("Tunjungan Plaza");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => {
      const destination = screen.getByRole("combobox", { name: "Tujuan" });
      expect(destination.className).toContain("border-destructive");
      expect(destination.closest('[class~="space-y-1.5"]')?.textContent).toContain("Gudang ini tidak memasok outlet terpilih");
    });
  });

  it("shows the condition refusal as a form error for an outlet destination (AC148)", async () => {
    mocks.create.mockRejectedValueOnce(new ApiClientError(400, "Kondisi tidak valid", { code: "STOCK_CONDITION_INVALID" }));
    await openItemsStep("Tunjungan Plaza");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    expect(await screen.findByText("Kondisi ini tidak bisa ditransfer ke atau dari outlet")).toBeDefined();
  });

  it("shows the saved outlet of a draft in Tujuan", () => {
    const transfer = {
      slug: "trf-1", entity_type: "FG", stock_domain: "ITEM", status: "DRAFT", version: 1, notes: null,
      source_warehouse: { slug: "wh-a", name: "Gudang A" }, destination_warehouse: { slug: "otl-tp", name: "Tunjungan Plaza" },
      source: { kind: "WAREHOUSE", slug: "wh-a", name: "Gudang A" }, destination: { kind: "OUTLET", slug: "otl-tp", name: "Tunjungan Plaza" },
      items: [],
    } as unknown as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>;
    mocks.destinationOptions = [WAREHOUSE_B];
    renderForm(transfer);
    expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).toContain("Tunjungan Plaza");
  });
});

// S7f security finding 2 (FF05, FS01): a Gudang and an outlet may share one slug, so the option value carries the kind.
describe("TransferForm destination with one slug in a Gudang and an outlet", () => {
  const SHARED_WAREHOUSE: DestinationOption = { slug: "shared", name: "Gudang Bersama", type: ["FINISH_GOODS"], route: "SUPPLY" };
  const SHARED_OUTLET: DestinationOption = { slug: "shared", name: "Outlet Bersama", type: [], route: "OUTLET" };

  it("submits destination_outlet_slug for the outlet row although the Gudang row is listed first", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-1", version: 1 });
    mocks.destinationOptions = [SHARED_WAREHOUSE, SHARED_OUTLET];
    await openItemsStep("Outlet Bersama");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const body = mocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toMatchObject({ destination_outlet_slug: "shared" });
    expect(body).not.toHaveProperty("destination_warehouse_slug");
    expect(body).not.toHaveProperty("destination");
  });

  it("submits destination_warehouse_slug for the Gudang row although the outlet row is listed first", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-1", version: 1 });
    mocks.destinationOptions = [SHARED_OUTLET, SHARED_WAREHOUSE];
    await openItemsStep("Gudang Bersama");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const body = mocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body).toMatchObject({ destination_warehouse_slug: "shared" });
    expect(body).not.toHaveProperty("destination_outlet_slug");
    expect(body).not.toHaveProperty("destination");
  });

  it("shows the name of the picked row, not the name of the row with the same slug", async () => {
    mocks.destinationOptions = [SHARED_WAREHOUSE, SHARED_OUTLET];
    renderForm();
    await chooseEntity("Finish Good");
    await chooseDestination("Outlet Bersama");
    expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).toContain("Outlet Bersama");
    expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).not.toContain("Gudang Bersama");
  });

  it("keeps the outlet of a saved draft in Tujuan when a Gudang option has its slug", () => {
    const transfer = {
      slug: "trf-1", entity_type: "FG", stock_domain: "ITEM", status: "DRAFT", version: 1, notes: null,
      source_warehouse: { slug: "wh-a", name: "Gudang A" }, destination_warehouse: { slug: "shared", name: "Outlet Bersama" },
      source: { kind: "WAREHOUSE", slug: "wh-a", name: "Gudang A" }, destination: { kind: "OUTLET", slug: "shared", name: "Outlet Bersama" },
      items: [],
    } as unknown as NonNullable<Parameters<typeof TransferForm>[0]["transfer"]>;
    mocks.destinationOptions = [SHARED_WAREHOUSE];
    renderForm(transfer);
    expect(screen.getByRole("combobox", { name: "Tujuan" }).textContent).toContain("Outlet Bersama");
  });

  it("lets an outlet have the slug of the source Gudang", async () => {
    mocks.create.mockResolvedValueOnce({ slug: "trf-1", version: 1 });
    mocks.destinationOptions = [{ slug: "wh-a", name: "Outlet Sama Asal", type: [], route: "OUTLET" }];
    await openItemsStep("Outlet Sama Asal");
    await addItemLine();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0]?.[0]).toMatchObject({ source_warehouse_slug: "wh-a", destination_outlet_slug: "wh-a" });
  });
});
