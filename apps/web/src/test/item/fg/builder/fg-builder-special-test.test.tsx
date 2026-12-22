// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form/main";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import { FgBuilderStepDetail } from "@/features/item/fg/builder/components/fg-builder-step-detail";
import { FgBuilderStepPembelian } from "@/features/item/fg/builder/components/fg-builder-step-pembelian";
import { FgBuilderStepReview } from "@/features/item/fg/builder/components/fg-builder-step-review";

vi.mock("@/features/master/size/use.size-picker", () => ({
  useSizeSelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/item/components/item-unit-conversion-field", () => ({ ItemUnitConversionSummary: () => null }));
vi.mock("@/features/item/use-item-supplier-options", () => ({ useItemSupplierOptions: () => [] }));

const HELP = "QC wajib mencatat uji khusus saat Cek Kualitas item ini.";

type Methods = ReturnType<typeof useForm<FgBuilderFormValues>>;
let methods: Methods | null = null;

function DetailHarness({ defaults }: { defaults: Partial<FgBuilderFormValues> }) {
  const form = useForm<FgBuilderFormValues>({ defaultValues: defaults });
  methods = form;
  return (
    <Form methods={form} onSubmit={form.handleSubmit(() => undefined)}>
      <FgBuilderStepDetail control={form.control} />
    </Form>
  );
}

function PembelianHarness({ defaults }: { defaults: Partial<FgBuilderFormValues> }) {
  const form = useForm<FgBuilderFormValues>({ defaultValues: defaults });
  methods = form;
  return (
    <Form methods={form} onSubmit={form.handleSubmit(() => undefined)}>
      <FgBuilderStepPembelian canEditSuppliers />
    </Form>
  );
}

function reviewValues(overrides: Partial<FgBuilderFormValues>): FgBuilderFormValues {
  return {
    sku: "GOR-30", name: "Gor", category: "Parfum", unit: "PCS", is_others: false, status: "ACTIVE", description: "",
    plan_purchase: false, suppliers: [], ...overrides,
  } as unknown as FgBuilderFormValues;
}

// jsdom has no ResizeObserver; the Radix checkbox reads it.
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
  methods = null;
});

describe("FG Builder Detail step: no Wajib uji khusus checkbox (Q5)", () => {
  it("shows no checkbox even while Rencanakan Pembelian is on", () => {
    render(<DetailHarness defaults={{ plan_purchase: true, special_test_required: false }} />);

    expect(screen.queryByRole("checkbox", { name: "Wajib uji khusus" })).toBeNull();
    expect(screen.queryByText(HELP)).toBeNull();
  });
});

describe("FG Builder Pembelian step: Wajib uji khusus (BR2, AC2, AC3)", () => {
  it("hides the checkbox while Rencanakan Pembelian is off", () => {
    render(<PembelianHarness defaults={{ plan_purchase: false, special_test_required: false }} />);

    expect(screen.queryByRole("checkbox", { name: "Wajib uji khusus" })).toBeNull();
    expect(screen.queryByText(HELP)).toBeNull();
  });

  it("shows the checkbox with the help text while Rencanakan Pembelian is on, and ticking sets the value", () => {
    render(<PembelianHarness defaults={{ plan_purchase: true, special_test_required: false }} />);

    const checkbox = screen.getByRole("checkbox", { name: "Wajib uji khusus" });
    expect(screen.getByText(HELP)).toBeTruthy();
    fireEvent.click(checkbox);

    expect(methods?.getValues("special_test_required")).toBe(true);
  });
});

describe("FG Builder: turning Rencanakan Pembelian off clears the flag (BR2, AC3)", () => {
  const SUPPLIER_ROW = {
    supplier_slug: "pt-kaca-jaya", new_supplier: null, currency: "IDR", unit_price: "1000", min_buy: "", lead_time: "", is_preferred: true,
  } as const;

  function BothSteps({ suppliers = [] }: { suppliers?: FgBuilderFormValues["suppliers"] }) {
    return <PembelianHarness defaults={{ plan_purchase: true, special_test_required: true, suppliers }} />;
  }

  it("clears and hides the checkbox when the setting goes off, and shows it unticked when it goes on again", () => {
    render(<BothSteps />);
    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));
    expect(methods?.getValues("special_test_required")).toBe(false);
    expect(screen.queryByRole("checkbox", { name: "Wajib uji khusus" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));

    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("false");
  });

  it("clears the flag when the Matikan dialog confirms turning the setting off with supplier rows", async () => {
    render(<BothSteps suppliers={[SUPPLIER_ROW]} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));
    // The rows hold, so the dialog asks first and nothing changes until it confirms.
    expect(methods?.getValues("special_test_required")).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Matikan" }));

    expect(methods?.getValues("plan_purchase")).toBe(false);
    expect(methods?.getValues("special_test_required")).toBe(false);
    // The modal dialog hides the page from the role queries until it closes.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));
    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("false");
  });
});

describe("FG Builder Review step: Wajib uji khusus (AC3)", () => {
  const review = (values: FgBuilderFormValues) =>
    render(<FgBuilderStepReview values={values} supplierKeys={[]} onEdit={vi.fn()} />);
  // A review section is the card that holds the h3 of its title.
  const section = (title: string) => {
    const card = screen.getByRole("heading", { name: title }).parentElement?.parentElement;
    if (!card) throw new Error(`No review section ${title}`);
    return card;
  };

  it("lists Ya in the Pembelian section for a purchasable FG with the flag on (Q7)", () => {
    review(reviewValues({ plan_purchase: true, special_test_required: true }));

    expect(within(section("Pembelian")).getByText("Wajib uji khusus").nextElementSibling?.textContent).toBe("Ya");
    expect(within(section("Detail")).queryByText("Wajib uji khusus")).toBeNull();
  });

  it("lists Tidak while Rencanakan Pembelian is off, whatever the form value holds (Q7)", () => {
    review(reviewValues({ plan_purchase: false, special_test_required: true }));

    expect(within(section("Pembelian")).getByText("Wajib uji khusus").nextElementSibling?.textContent).toBe("Tidak");
    expect(within(section("Detail")).queryByText("Wajib uji khusus")).toBeNull();
  });
});
