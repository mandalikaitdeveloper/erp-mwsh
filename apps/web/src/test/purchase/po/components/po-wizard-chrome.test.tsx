// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoWizardFooter, PoWizardStepper } from "@/features/purchase/po/components/form/po-wizard-chrome";

afterEach(cleanup);

describe("PoWizardStepper (shared Stepper)", () => {
    test("lists the four steps with the shared component and marks the current and the done ones", () => {
        render(<PoWizardStepper step="material" />);
        const nav = screen.getByRole("navigation", { name: "Langkah draf PO" });
        const items = within(nav).getAllByRole("listitem");
        expect(items.map((item) => item.getAttribute("data-state"))).toEqual(["done", "current", "next", "next"]);
        expect(items.map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
        expect(items[0]?.textContent).toContain("Supplier dan Tujuan");
        expect(items[0]?.textContent).toContain("(Selesai)");
        expect(items.map((item) => item.textContent?.replace(/\(Selesai\)/, "").replace(/^\d/, "").trim())).toEqual(["Supplier dan Tujuan", "Material", "Biaya dan Termin", "Ringkasan"]);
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

    test("Lanjut and Buat Draf are different elements, so one click cannot be both (QA Q1)", () => {
        const view = render(<PoWizardFooter step="charges" {...props} />);
        const next = screen.getByRole("button", { name: "Lanjut" });
        view.rerender(<PoWizardFooter step="summary" {...props} />);
        const save = screen.getByRole("button", { name: "Buat Draf" });
        // The Lanjut node a click was dispatched on is gone: its default action has nothing to submit.
        expect(next.isConnected).toBe(false);
        expect(save).not.toBe(next);
        expect((save as HTMLButtonElement).type).toBe("submit");
        // And back: the Save node is gone, not turned into a Lanjut.
        view.rerender(<PoWizardFooter step="charges" {...props} />);
        expect(save.isConnected).toBe(false);
    });

    test("only a click on the Save button signals the save intent", () => {
        const onSaveIntent = vi.fn();
        render(<PoWizardFooter step="summary" {...props} onSaveIntent={onSaveIntent} />);
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        expect(onSaveIntent).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        expect(onSaveIntent).toHaveBeenCalledTimes(1);
    });

    test("the footer stays in view while the page scrolls, and holds only the finishing actions (DS-B02)", () => {
        const { container } = render(<PoWizardFooter step="summary" {...props} />);
        const footer = container.querySelector("footer")!;
        expect(footer.className).toContain("sticky");
        expect(within(footer).getAllByRole("button").map((button) => button.textContent)).toEqual(["Kembali", "Buat Draf"]);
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
