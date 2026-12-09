import { Controller, type Control, type FieldPath } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectFilter, type Option } from "@/components/ui/form/select";
import { Input } from "@/components/ui/input";
import type { ProjectionFormValues } from "@/features/prodev/projection-form.schema";

type Name = FieldPath<ProjectionFormValues>;

interface RowSelectProps {
    name: Name;
    control: Control<ProjectionFormValues>;
    options: Option[];
    ariaLabel: string;
    placeholder: string;
    isLoading?: boolean;
    disabled?: boolean;
    onSearchChange?: (search: string) => void;
    /** Return false to refuse the pick (the form keeps its value). */
    onPick?: (value: string) => boolean | void;
}

/** Select for a table cell: a label-less control with an accessible name and its field error. */
export function RowSelect({
    name,
    control,
    options,
    ariaLabel,
    placeholder,
    isLoading,
    disabled,
    onSearchChange,
    onPick,
}: RowSelectProps) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field, fieldState }) => (
                <div className="flex min-w-48 flex-col gap-1">
                    <SelectFilter
                        value={typeof field.value === "string" ? field.value : ""}
                        options={options}
                        placeholder={placeholder}
                        aria-label={ariaLabel}
                        aria-invalid={fieldState.error ? true : undefined}
                        isLoading={isLoading}
                        disabled={disabled}
                        canSearching
                        onSearchChange={onSearchChange}
                        onChange={(value) => {
                            const picked = String(value);
                            if (onPick?.(picked) === false) return;
                            field.onChange(picked);
                        }}
                    />
                    {fieldState.error?.message && (
                        <p role="alert" className="text-xs text-destructive">
                            {fieldState.error.message}
                        </p>
                    )}
                </div>
            )}
        />
    );
}

interface RowInputProps {
    name: Name;
    control: Control<ProjectionFormValues>;
    ariaLabel: string;
    placeholder?: string;
    maxLength?: number;
    /** Runs after the value changed. */
    onEdit?: () => void;
}

/** Text input for a table cell: a label-less control with an accessible name and its field error. */
export function RowInput({ name, control, ariaLabel, placeholder, maxLength, onEdit }: RowInputProps) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field, fieldState }) => (
                <div className="flex min-w-40 flex-col gap-1">
                    <Input
                        value={typeof field.value === "string" ? field.value : ""}
                        aria-label={ariaLabel}
                        aria-invalid={fieldState.error ? true : undefined}
                        placeholder={placeholder}
                        maxLength={maxLength}
                        className="h-9"
                        onBlur={field.onBlur}
                        onChange={(event) => {
                            field.onChange(event.target.value);
                            onEdit?.();
                        }}
                    />
                    {fieldState.error?.message && (
                        <p role="alert" className="text-xs text-destructive">
                            {fieldState.error.message}
                        </p>
                    )}
                </div>
            )}
        />
    );
}

interface RowCheckboxProps {
    name: Name;
    control: Control<ProjectionFormValues>;
    ariaLabel: string;
    disabled?: boolean;
    /** Runs after the value changed. */
    onToggle?: () => void;
}

/** Checkbox for a table cell. The column header gives the visible label. */
export function RowCheckbox({ name, control, ariaLabel, disabled, onToggle }: RowCheckboxProps) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field }) => (
                <Checkbox
                    checked={field.value === true}
                    aria-label={ariaLabel}
                    disabled={disabled}
                    onCheckedChange={(checked) => {
                        field.onChange(checked);
                        onToggle?.();
                    }}
                />
            )}
        />
    );
}
