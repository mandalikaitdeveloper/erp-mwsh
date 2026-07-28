/* eslint-disable @typescript-eslint/no-explicit-any */
// components/ui/form/input.tsx
import { Input } from "../input";
import { cn } from "@/lib/utils";
import { Eye, EyeOff } from "lucide-react";
import { Controller } from "react-hook-form";

type PropsInputForm = {
    name: string;
    control?: any;
    label?: string;
    error?: { message?: string };
    showVisibilityToggle?: boolean;
    onToggleVisibility?: () => void;
    isVisible?: boolean;
    suffix?: React.ReactNode;
};

export function InputForm({
    name,
    control,
    label,
    error,
    className,
    showVisibilityToggle = false,
    onToggleVisibility,
    isVisible,
    suffix,
    ...props
}: React.ComponentProps<"input"> & PropsInputForm) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field: { onChange, ...field } }) => (
                <div className="w-full space-y-2">
                    {label && (
                        <label htmlFor={name} className="block uppercase text-[10px] font-extrabold text-muted-foreground mb-1.5">
                            {label}
                            {props.required && <span className="text-red-500 ml-1">*</span>}
                        </label>
                    )}

                    <div className="relative">
                        <Input
                            {...field}
                            {...props}
                            id={name}
                            value={field.value ?? ""}
                            onChange={(e) => {
                                const val = e.target.value;
                                const parsedValue = props.type === "number" ? (val === "" ? 0 : Number(val)) : val;
                                onChange(parsedValue);
                                if (props.onChange) {
                                    props.onChange(e);
                                }
                            }}
                            onWheel={(e) => props.type === "number" && e.currentTarget.blur()}
                            className={cn(
                                "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40",
                                suffix && !showVisibilityToggle && "pr-10",
                                className,
                                error && "border-red-500"
                            )}
                        />

                        {showVisibilityToggle && (
                            <button
                                type="button"
                                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700"
                                onClick={onToggleVisibility}
                            >
                                {isVisible ? (
                                    <EyeOff size={18} aria-label="Sembunyikan password" />
                                ) : (
                                    <Eye size={18} aria-label="Tampilkan password" />
                                )}
                            </button>
                        )}

                        {suffix && !showVisibilityToggle && (
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                                {suffix}
                            </div>
                        )}
                    </div>

                    {error?.message && <p className="text-red-500 text-xs mt-1">{error.message}</p>}
                </div>
            )}
        />
    );
}
