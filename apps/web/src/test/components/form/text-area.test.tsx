/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { TextareaForm } from "@/components/ui/form/text.area";

function Harness({
    onChange,
}: {
    onChange?: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
}) {
    const form = useForm<{ notes: string }>({ defaultValues: { notes: "" } });
    return (
        <TextareaForm
            name="notes"
            control={form.control}
            label="Catatan"
            maxLength={500}
            onChange={onChange}
        />
    );
}

describe("TextareaForm", () => {
    test("keeps the typed value visible when a consumer passes onChange", () => {
        const onChange = vi.fn();
        render(<Harness onChange={onChange} />);

        const textarea = screen.getByLabelText("Catatan") as HTMLTextAreaElement;
        fireEvent.change(textarea, { target: { value: "Surat jalan 001" } });

        expect(textarea.value).toBe("Surat jalan 001");
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    test("keeps the typed value visible without a consumer onChange", () => {
        render(<Harness />);

        const textarea = screen.getByLabelText("Catatan") as HTMLTextAreaElement;
        fireEvent.change(textarea, { target: { value: "Catatan bebas" } });

        expect(textarea.value).toBe("Catatan bebas");
    });

    // m2-R1-F4: a form whose schema bounds the normalized text counts that text and sets no native limit on the raw text.
    test("with lengthOf, the counter counts the normalized text and the textarea has no native maxlength", () => {
        function Normalized() {
            const form = useForm<{ notes: string }>({ defaultValues: { notes: "" } });
            return <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={500} lengthOf={(value) => value.replace(/\n/g, "").trim().length} />;
        }
        render(<Normalized />);

        const textarea = screen.getByLabelText("Catatan") as HTMLTextAreaElement;
        const pasted = `${"a".repeat(499)}\nb`;
        fireEvent.change(textarea, { target: { value: pasted } });

        expect(textarea.hasAttribute("maxlength")).toBe(false);
        expect(textarea.value).toBe(pasted);
        expect(screen.getByText("500/500")).toBeTruthy();
    });

    test("without lengthOf, the native maxlength and the raw counter stay", () => {
        render(<Harness />);

        const textarea = screen.getByLabelText("Catatan") as HTMLTextAreaElement;
        expect(textarea.getAttribute("maxlength")).toBe("500");
        fireEvent.change(textarea, { target: { value: "abc" } });
        expect(screen.getByText("3/500")).toBeTruthy();
    });
});
