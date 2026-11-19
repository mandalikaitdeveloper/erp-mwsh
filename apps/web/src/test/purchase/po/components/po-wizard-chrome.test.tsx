// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoWizardFooter, PoWizardStepper } from "@/features/purchase/po/components/form/po-wizard-chrome";

afterEach(cleanup);

describe("PoWizardStepper", () => {
    test("lists the four steps and marks the current one", () => {
        render(<PoWizardStepper step="material" />);
        const list = within(screen.getByRole("navigation", { name: "Langkah draf PO" })).getAllByRole("listitem");
        expect(list.map((item) => item.textContent)).toEqual(["1Supplier dan Tujuan", "2Material", "3Biaya dan Termin", "4Ringkasan"]);
        expect(list.map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
    });
});

describe("PoWizardFooter", () => {
    const props = { onBack: vi.fn(), onNext: vi.fn(), saveLabel: "Buat Draf", pending: false };

    test("steps 1 to 3 offer Kembali and Lanjut, and no save", () => {
        render(<PoWizardFooter step="supplier" {...props} />);
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
        expect(props.onBack).toHaveBeenCalledTimes(1);
        expect(props.onNext).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("button", { name: "Buat Draf" })).toBeNull();
        expect((screen.getByRole("button", { name: "Lanjut" }) as HTMLButtonElement).type).toBe("button");
    });

    test("only the summary saves, with one primary submit action", () => {
        render(<PoWizardFooter step="summary" {...props} />);
        expect(screen.queryByRole("button", { name: "Lanjut" })).toBeNull();
        expect((screen.getByRole("button", { name: "Buat Draf" }) as HTMLButtonElement).type).toBe("submit");
    });

    test("shows progress and blocks a second save while pending or in conflict", () => {
        const { rerender } = render(<PoWizardFooter step="summary" {...props} pending />);
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
        rerender(<PoWizardFooter step="summary" {...props} pending={false} blocked />);
        expect((screen.getByRole("button", { name: "Buat Draf" }) as HTMLButtonElement).disabled).toBe(true);
    });
});
