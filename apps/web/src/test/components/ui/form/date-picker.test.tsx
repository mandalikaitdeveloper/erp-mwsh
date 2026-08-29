// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DatePickerForm, DateRangePickerFilter } from "@/components/ui/form/date-picker";

vi.mock("@/components/ui/calendar", () => ({
    Calendar: ({ selected }: { selected?: Date }) => (
        <output data-testid="selected-date">
            {selected ? `${selected.getFullYear()}-${selected.getMonth() + 1}-${selected.getDate()}` : "undefined"}
        </output>
    ),
}));

const originalTimezone = process.env.TZ;

afterEach(() => {
    process.env.TZ = originalTimezone;
});

type FormValues = { date?: string };

function Harness() {
    const form = useForm<FormValues>({ defaultValues: { date: "2026-08-27" } });
    const date = useWatch({ control: form.control, name: "date" });
    return (
        <FormProvider {...form}>
            <DatePickerForm name="date" control={form.control} label="Tanggal" clearable />
            <output data-testid="date-value">{date ?? "undefined"}</output>
        </FormProvider>
    );
}

function DisabledHarness() {
    const form = useForm<FormValues>({ defaultValues: { date: "2026-08-27" } });
    return (
        <FormProvider {...form}>
            <DatePickerForm
                name="date"
                control={form.control}
                label="Tanggal"
                clearable
                disabled
            />
        </FormProvider>
    );
}

describe("DatePickerForm", () => {
    it("round-trips a date-only value as the same local calendar day west of UTC", () => {
        process.env.TZ = "America/Los_Angeles";
        render(<Harness />);

        expect(screen.getByRole("button", { name: "Tanggal" }).textContent).toContain("August 27th, 2026");

        fireEvent.click(screen.getByRole("button", { name: "Tanggal" }));
        expect(screen.getByTestId("selected-date").textContent).toBe("2026-8-27");
    });

    it.each(["Enter", " "])("clears the date with keyboard key %s without opening the calendar", async (key) => {
        render(<Harness />);

        const clearButton = screen.getByRole("button", { name: "Hapus tanggal" });
        const dateTrigger = screen.getByRole("button", { name: "Tanggal" });
        expect(clearButton.parentElement).toBe(dateTrigger.parentElement);
        expect(clearButton.parentElement?.parentElement).not.toBe(dateTrigger.parentElement);
        fireEvent.keyDown(clearButton, { key });

        await waitFor(() => expect(screen.getByTestId("date-value").textContent).toBe("undefined"));
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("does not clear a disabled date with click or keyboard", () => {
        render(<DisabledHarness />);

        const clearButton = screen.getByRole("button", { name: "Hapus tanggal" });
        expect(clearButton).toHaveProperty("disabled", true);

        fireEvent.click(clearButton);
        fireEvent.keyDown(clearButton, { key: "Enter" });
        fireEvent.keyDown(clearButton, { key: " " });

        const datePicker = screen.getByRole("button", { name: "Tanggal" });
        expect(datePicker.textContent).toContain("2026");
        expect(datePicker.textContent).not.toContain("Pilih tanggal");
    });
});

describe("DateRangePickerFilter", () => {
    it.each(["click", "Enter", " "])("does not clear a disabled range with %s", (interaction) => {
        const onChange = vi.fn();
        render(
            <DateRangePickerFilter
                from="2026-08-01"
                to="2026-08-27"
                disabled
                onChange={onChange}
            />,
        );

        const clearButton = screen.getByRole("button", { name: "Hapus rentang tanggal" });
        expect(clearButton).toHaveProperty("disabled", true);
        if (interaction === "click") fireEvent.click(clearButton);
        else fireEvent.keyDown(clearButton, { key: interaction });

        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByRole("combobox").textContent).toContain("01 Aug 2026");
    });
});
