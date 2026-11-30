/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { Form } from "@/components/ui/form/main";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}

const options = [{ value: "30", label: "30 ml" }];
const wholeNumberAboveZero = (text: string) => /^\d+$/.test(text.trim()) && Number(text.trim()) > 0;

function Harness({ canCreate, emptyText }: { canCreate?: (text: string) => boolean; emptyText?: string }) {
    const methods = useForm({ defaultValues: { size: "" } });
    return (
        <Form methods={methods}>
            <EnhancedCreatableCombobox
                name="size"
                label="Ukuran"
                options={options}
                canCreate={canCreate}
                emptyText={emptyText}
            />
        </Form>
    );
}

function typeSearch(value: string) {
    fireEvent.click(screen.getByRole("combobox", { name: "Ukuran" }));
    fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value } });
}

beforeAll(() => {
    globalThis.ResizeObserver = ResizeObserverMock;
    Element.prototype.scrollIntoView ??= () => {};
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => undefined;
});

afterEach(cleanup);

describe("EnhancedCreatableCombobox canCreate", () => {
    test("offers Buat baru for text that canCreate allows", () => {
        render(<Harness canCreate={wholeNumberAboveZero} />);
        typeSearch("45");

        expect(screen.getByRole("option", { name: "Buat baru: 45" })).toBeTruthy();
    });

    test("hides Buat baru for text that canCreate refuses and shows the empty text", () => {
        render(<Harness canCreate={wholeNumberAboveZero} emptyText="Ukuran tidak ditemukan" />);
        typeSearch("XL");

        expect(screen.queryByRole("option", { name: /^Buat baru/ })).toBeNull();
        expect(screen.getByText("Ukuran tidak ditemukan")).toBeTruthy();
    });

    test("keeps Buat baru for any text when no canCreate is given", () => {
        render(<Harness />);
        typeSearch("XL");

        expect(screen.getByRole("option", { name: "Buat baru: XL" })).toBeTruthy();
    });

    test("shows no empty text when no canCreate is given", () => {
        render(<Harness emptyText="Ukuran tidak ditemukan" />);
        typeSearch("XL");

        expect(screen.queryByText("Ukuran tidak ditemukan")).toBeNull();
    });
});
