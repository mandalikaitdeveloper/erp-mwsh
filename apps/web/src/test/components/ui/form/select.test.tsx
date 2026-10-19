// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { useForm, FormProvider } from "react-hook-form";
import { SelectForm, type Option } from "@/components/ui/form/select";

const options: Option[] = [
    { value: "a", label: "Dodi Saputra", description: "dodi@example.com" },
    { value: "b", label: "Eka", description: "zed@example.com" },
];

function SelectHarness({ onSearchChange }: { onSearchChange?: (value: string) => void }) {
    const form = useForm<{ officer: string }>({ defaultValues: { officer: "" } });

    return (
        <FormProvider {...form}>
            <SelectForm name="officer" control={form.control} label="Petugas" options={options} canSearching onSearchChange={onSearchChange} />
        </FormProvider>
    );
}

beforeAll(() => {
    // cmdk scrolls the active option into view; jsdom has no scrollIntoView or ResizeObserver.
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

const optionNames = () => screen.queryAllByRole("option").map((node) => node.textContent);

describe("SelectForm search", () => {
    test("filters the options locally by label without onSearchChange", () => {
        render(<SelectHarness />);

        fireEvent.click(screen.getByRole("combobox"));
        fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "zed" } });

        expect(optionNames()).toEqual([]);
    });

    test("sends the search text to onSearchChange and shows the options that the caller gives", () => {
        const onSearchChange = vi.fn();
        render(<SelectHarness onSearchChange={onSearchChange} />);

        fireEvent.click(screen.getByRole("combobox"));
        fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "zed" } });

        expect(onSearchChange).toHaveBeenLastCalledWith("zed");
        // The server matched "zed" on the e-mail address; a local label filter would hide it.
        expect(optionNames()).toEqual(["Dodi Saputradodi@example.com", "Ekazed@example.com"]);
    });

    test("clears the caller search when an option closes the list", () => {
        const onSearchChange = vi.fn();
        render(<SelectHarness onSearchChange={onSearchChange} />);

        fireEvent.click(screen.getByRole("combobox"));
        fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "zed" } });
        fireEvent.click(screen.getByRole("option", { name: /Eka/ }));

        expect(onSearchChange).toHaveBeenLastCalledWith("");
        expect(screen.getByRole("combobox").textContent).toContain("Eka");
    });
});
