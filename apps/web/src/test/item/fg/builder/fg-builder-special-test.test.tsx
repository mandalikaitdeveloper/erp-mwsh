// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

describe("FG Builder Detail step: Wajib uji khusus (BR2, AC2, AC3)", () => {
  it("hides the checkbox while Rencanakan Pembelian is off", () => {
    render(<DetailHarness defaults={{ plan_purchase: false, special_test_required: false }} />);

    expect(screen.queryByRole("checkbox", { name: "Wajib uji khusus" })).toBeNull();
    expect(screen.queryByText(HELP)).toBeNull();
  });

  it("shows the checkbox below Others with the help text while Rencanakan Pembelian is on (DS-O01)", () => {
    render(<DetailHarness defaults={{ plan_purchase: true, special_test_required: false }} />);

    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" })).toBeTruthy();
    expect(screen.getByText(HELP)).toBeTruthy();
    const labels = Array.from(document.querySelectorAll("label")).map((label) => label.textContent?.trim());
    expect(labels.indexOf("Wajib uji khusus")).toBe(labels.indexOf("Others") + 1);
  });

  it("hides the checkbox again when Rencanakan Pembelian turns off", () => {
    render(<DetailHarness defaults={{ plan_purchase: true, special_test_required: true }} />);
    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("true");

    act(() => methods?.setValue("plan_purchase", false));

    expect(screen.queryByRole("checkbox", { name: "Wajib uji khusus" })).toBeNull();
  });
});

describe("FG Builder: turning Rencanakan Pembelian off clears the flag (BR2, AC3)", () => {
  function BothSteps() {
    const form = useForm<FgBuilderFormValues>({ defaultValues: { plan_purchase: true, special_test_required: true, suppliers: [] } });
    methods = form;
    return (
      <Form methods={form} onSubmit={form.handleSubmit(() => undefined)}>
        <FgBuilderStepDetail control={form.control} />
        <FgBuilderStepPembelian canEditSuppliers />
      </Form>
    );
  }

  it("shows the checkbox unticked after the setting goes off and on again", () => {
    render(<BothSteps />);
    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));
    expect(methods?.getValues("special_test_required")).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: "Rencanakan Pembelian" }));

    expect(screen.getByRole("checkbox", { name: "Wajib uji khusus" }).getAttribute("aria-checked")).toBe("false");
  });
});

describe("FG Builder Review step: Wajib uji khusus (AC3)", () => {
  const review = (values: FgBuilderFormValues) =>
    render(<FgBuilderStepReview values={values} supplierKeys={[]} onEdit={vi.fn()} />);

  it("lists Ya for a purchasable FG with the flag on", () => {
    review(reviewValues({ plan_purchase: true, special_test_required: true }));

    expect(screen.getByText("Wajib uji khusus").nextElementSibling?.textContent).toBe("Ya");
  });

  it("lists Tidak while Rencanakan Pembelian is off, whatever the form value holds", () => {
    review(reviewValues({ plan_purchase: false, special_test_required: true }));

    expect(screen.getByText("Wajib uji khusus").nextElementSibling?.textContent).toBe("Tidak");
  });
});
