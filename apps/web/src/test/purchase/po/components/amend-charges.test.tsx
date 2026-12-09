// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { AmendCharges } from "@/features/purchase/po/components/actions/amend-charges";
import type { AmendChargeRow, AmendFormValues, AmendState } from "@/features/purchase/po/components/actions/amend-form";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const picker = { options: [], bySlug: new Map(), isLoading: false, error: null };
const discount: AmendState["charges"][number] = { label: "Diskon", charge_type: "FIXED", value: "100000", category_slug: "diskon", billed_by: "SUPPLIER", treatment: "DISCOUNT" };
const vat: AmendState["charges"][number] = { label: "PPN", charge_type: "PERCENT", value: "11", category_slug: "ppn", billed_by: "SUPPLIER", treatment: "INPUT_VAT" };
const discountRow: AmendChargeRow = { amount: 100_000, amountIdr: 100_000, discount: true };
const vatRow: AmendChargeRow = { amount: 99_000, amountIdr: 99_000, discount: false };

function Harness({ charges, rowAmounts, sectionError, inactiveCategoryNotice }: { charges: AmendState["charges"]; rowAmounts: AmendChargeRow[]; sectionError?: string | null; inactiveCategoryNotice?: boolean }) {
    const form = useForm<AmendFormValues>({ defaultValues: { charges } as Partial<AmendFormValues> });
    return <FormProvider {...form}>
        <AmendCharges charges={charges} currencyChanged={false} picker={picker} fieldErrors={{}} onChange={() => undefined}
            currency="IDR" rowAmounts={rowAmounts} sectionError={sectionError ?? null} inactiveCategoryNotice={inactiveCategoryNotice ?? false} />
    </FormProvider>;
}

describe("AmendCharges discount rows (po-discount AC15, ui.md)", () => {
    test("shows a discount row amount with a minus sign and another row without it", () => {
        render(<Harness charges={[discount, vat]} rowAmounts={[discountRow, vatRow]} />);
        expect(screen.getByText("− Rp100.000")).toBeDefined();
        expect(screen.getByText("Rp99.000")).toBeDefined();
        expect(screen.queryByText("− Rp99.000")).toBeNull();
    });

    test("takes the sign from the preview row, not from the stored treatment of the state (BR8)", () => {
        render(<Harness charges={[{ ...discount, treatment: "LANDED_COST" }]} rowAmounts={[discountRow]} />);
        expect(screen.getByText("− Rp100.000")).toBeDefined();
    });

    test("shows the message of the charge section, from the preview or from the server", () => {
        render(<Harness charges={[discount]} rowAmounts={[discountRow]} sectionError="Diskon melebihi nilai barang" />);
        expect(screen.getByText("Diskon melebihi nilai barang").getAttribute("role")).toBe("alert");
    });

    test("shows no alert without an error", () => {
        render(<Harness charges={[discount]} rowAmounts={[discountRow]} />);
        expect(screen.queryByText("Diskon melebihi nilai barang")).toBeNull();
    });

    test("shows the inactive category line only when the drawer asks for it (BR8, FD09)", () => {
        const line = "Jenis biaya nonaktif memakai perlakuan tersimpan pada pratinjau. Nilai akhir dihitung oleh server.";
        const { unmount } = render(<Harness charges={[discount]} rowAmounts={[discountRow]} inactiveCategoryNotice />);
        expect(screen.getByText(line)).toBeDefined();
        unmount();
        render(<Harness charges={[discount]} rowAmounts={[discountRow]} />);
        expect(screen.queryByText(line)).toBeNull();
    });
});

function StatefulHarness({ initial }: { initial: AmendState["charges"] }) {
    const [charges, setCharges] = useState(initial);
    const form = useForm<AmendFormValues>({ defaultValues: { charges } as Partial<AmendFormValues> });
    return <FormProvider {...form}>
        <AmendCharges charges={charges} currencyChanged={false} picker={picker} fieldErrors={{}} onChange={setCharges}
            currency="IDR" rowAmounts={charges.map(() => vatRow)} sectionError={null} inactiveCategoryNotice={false} />
    </FormProvider>;
}

describe("AmendCharges row identity (FT08)", () => {
    test("keeps the DOM of a surviving row when an earlier row is removed", () => {
        render(<StatefulHarness initial={[discount, vat]} />);
        const survivor = screen.getByLabelText("Hapus biaya 2");
        fireEvent.click(screen.getByLabelText("Hapus biaya 1"));
        expect(screen.queryByLabelText("Hapus biaya 2")).toBeNull();
        expect(screen.getByLabelText("Hapus biaya 1")).toBe(survivor);
    });

    test("keeps the DOM of the first row when a row is added after it", () => {
        render(<StatefulHarness initial={[discount]} />);
        const first = screen.getByLabelText("Hapus biaya 1");
        fireEvent.click(screen.getByRole("button", { name: /Tambah biaya/ }));
        expect(screen.getByLabelText("Hapus biaya 1")).toBe(first);
        expect(screen.getByLabelText("Hapus biaya 2")).toBeDefined();
    });
});
