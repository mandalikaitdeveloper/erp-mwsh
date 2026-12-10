import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

type StubProps<TFieldValues extends FieldValues, TName extends FieldPath<TFieldValues>> = {
    name: TName;
    control: Control<TFieldValues>;
    label?: string;
    options: Array<{ value: string; label: string }>;
    error?: { message?: string };
};

// Test stand-in for the shared SelectForm (a Radix popover that has its own tests). It keeps the contract the shipment
// sheet relies on: the label, the option list, a string value and the error text.
export function SelectForm<TFieldValues extends FieldValues, TName extends FieldPath<TFieldValues>>({ name, control, label, options, error }: StubProps<TFieldValues, TName>) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field }) => (
                <div>
                    <label htmlFor={`select-${name}`}>{label}</label>
                    <select id={`select-${name}`} value={field.value ?? ""} onChange={(event) => field.onChange(event.target.value)}>
                        <option value="">—</option>
                        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    {error?.message && <p>{error.message}</p>}
                </div>
            )}
        />
    );
}
