import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";

// Test stand-in for the shared DatePickerForm: the real one is a calendar popover that is exercised by its own feature.
// It keeps the contract the tracking forms rely on: a "YYYY-MM-DD" string value, a clear button that empties the field to
// undefined and calls `onClear`, the label, the disabled state and the error text.
type StubProps<TFieldValues extends FieldValues, TName extends FieldPath<TFieldValues>> = {
    name: TName;
    control: Control<TFieldValues>;
    label?: string;
    disabled?: boolean;
    clearable?: boolean;
    error?: { message?: string };
    onClear?: () => void;
};

export function DatePickerForm<TFieldValues extends FieldValues, TName extends FieldPath<TFieldValues>>({
    name,
    control,
    label,
    disabled,
    clearable,
    error,
    onClear,
}: StubProps<TFieldValues, TName>) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field }) => (
                <div>
                    <label htmlFor={`date-${name}`}>{label}</label>
                    <input id={`date-${name}`} type="date" value={field.value ?? ""} disabled={disabled} onChange={(event) => field.onChange(event.target.value)} />
                    {clearable && field.value ? (
                        <button type="button" aria-label={`Hapus ${label}`} disabled={disabled} onClick={() => { field.onChange(undefined); onClear?.(); }}>x</button>
                    ) : null}
                    {error?.message && <p>{error.message}</p>}
                </div>
            )}
        />
    );
}
