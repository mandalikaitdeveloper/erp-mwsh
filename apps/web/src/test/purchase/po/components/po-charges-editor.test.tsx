// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { POChargesEditor } from "@/features/purchase/po/components/form/po-charges-editor";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

function Harness({ charges = [] }: { charges?: PurchaseOrderFormValues["charges"] }) {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { charges } });
    return <FormProvider {...form}><POChargesEditor subtotal={10000} currency="IDR" /></FormProvider>;
}

describe("POChargesEditor", () => {
    test("adds and previews a percentage charge", async () => {
        render(<Harness charges={[{ label: "PPN", charge_type: "PERCENT", percent_value: "11", fixed_amount: "", category_slug: "legacy-other" }]} />);
        expect(screen.getByText(/1\.100/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /tambah biaya/i }));
        expect(screen.getAllByPlaceholderText(/label biaya/i)).toHaveLength(2);
    });
});
