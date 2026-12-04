// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ItemSupplierCard } from "@/features/item/components/item-supplier-card";
import type { ItemSupplierFormHost, ItemSupplierFormRow } from "@/features/item/item-supplier-form";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";

// A converted price would be a client-side price (FA10). The card must not ask for one, even with a rate.
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({
  useConvertToIdr: () => ({ idr: 15000 }),
}));

const OPTIONS: SupplierOption[] = [
  { slug: "us-co", name: "US Co", currency: "USD", country: "USA" },
];

const USD_ROW: ItemSupplierFormRow = {
  supplier_slug: "us-co",
  new_supplier: null,
  currency: "USD",
  unit_price: "100",
  min_buy: "",
  lead_time: "",
  is_preferred: false,
};

function CardHarness({ row }: { row: ItemSupplierFormRow }) {
  const form = useForm<ItemSupplierFormHost>({ defaultValues: { suppliers: [row] } });
  return (
    <FormProvider {...form}>
      <ItemSupplierCard index={0} options={OPTIONS} readOnly={false} onRemove={vi.fn()} />
    </FormProvider>
  );
}

// jsdom has no ResizeObserver; the Radix popover reads it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(() => {
  cleanup();
});

describe("ItemSupplierCard price (FA10, ui.md)", () => {
  it("shows the stored foreign price without a converted IDR hint", () => {
    render(<CardHarness row={USD_ROW} />);

    expect(screen.getByLabelText("Harga", { exact: false })).toBeTruthy();
    expect(screen.queryByText(/≈/)).toBeNull();
  });
});

/** The closest grid that holds a field. Each field of a card sits in such a grid (DS-O01). */
function fieldGrid(element: HTMLElement): HTMLElement {
  const grid = element.closest<HTMLElement>(".grid");
  if (!grid) throw new Error("the field is not in a grid");
  return grid;
}

describe("ItemSupplierCard one field per row (BR8, DS-O01)", () => {
  it("shows Harga, Mata Uang, MOQ, and Lead Time each in a one-column row (AC23)", () => {
    render(<CardHarness row={USD_ROW} />);

    const fields = [
      screen.getByLabelText("Harga", { exact: false }),
      screen.getByLabelText("Mata uang supplier 1"),
      screen.getByLabelText("MOQ", { exact: false }),
      screen.getByLabelText("Lead Time", { exact: false }),
    ];
    for (const field of fields) {
      const grid = fieldGrid(field);
      expect(grid.className).toMatch(/\bgrid-cols-1\b/);
      expect(grid.className).not.toMatch(/grid-cols-2/);
    }
  });

  it("shows the new supplier fields in a one-column row", () => {
    render(
      <CardHarness
        row={{ ...USD_ROW, supplier_slug: undefined, new_supplier: { name: "", country: "", source: "LOCAL", currency: "USD" } }}
      />,
    );

    const grid = fieldGrid(screen.getByLabelText("Nama", { exact: false }));
    expect(grid.className).toMatch(/\bgrid-cols-1\b/);
    expect(grid.className).not.toMatch(/grid-cols-2/);
  });
});

describe("ItemSupplierCard Utama toggle (AC17, ui.md, DS-N04)", () => {
  it("disables the Utama toggle of the Utama card and shows the reason on focus (AC17)", async () => {
    render(<CardHarness row={{ ...USD_ROW, is_preferred: true }} />);
    const toggle = screen.getByRole("switch", { name: "Utama supplier 1" }) as HTMLButtonElement;

    expect(toggle.disabled).toBe(true);
    fireEvent.focus(toggle.parentElement as HTMLElement);

    expect((await screen.findAllByText("Supplier utama wajib ada. Aktifkan Utama di supplier lain untuk memindahkannya.")).length).toBeGreaterThan(0);
  });

  it("keeps the Utama toggle of another card enabled so it can move Utama (AC17)", () => {
    render(<CardHarness row={USD_ROW} />);

    expect((screen.getByRole("switch", { name: "Utama supplier 1" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
