import * as React from "react";
import { format } from "date-fns";
import { Calendar as CalendarIcon, ChevronDown, X } from "lucide-react";
import { Controller } from "react-hook-form";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DatePickerFormProps {
    name: string;
    control: any;
    label?: string;
    placeholder?: string;
    description?: string;
    required?: boolean;
    disabled?: boolean;
    error?: { message?: string };
    className?: string;
}

export function DatePickerForm({
    name,
    control,
    label,
    placeholder = "Pilih tanggal",
    description,
    required,
    disabled,
    error,
    className,
}: DatePickerFormProps) {
    return (
        <Controller
            name={name}
            control={control}
            render={({ field }) => (
                <div className={cn("flex flex-col gap-1.5 w-full", className)}>
                    {label && (
                        <label className="block uppercase text-[10px] font-extrabold text-muted-foreground mb-1">
                            {label}
                            {required && <span className="text-destructive ml-1">*</span>}
                        </label>
                    )}
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant={"outline"}
                                className={cn(
                                    "w-full justify-start text-left font-medium border-border h-9 px-3 text-sm shadow-none focus:ring-1 focus:ring-primary/40",
                                    !field.value && "text-muted-foreground",
                                    error && "border-destructive",
                                    disabled && "opacity-50 cursor-not-allowed",
                                )}
                                disabled={disabled}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4 opacity-50" />
                                {field.value ? (
                                    format(new Date(field.value), "PPP")
                                ) : (
                                    <span>{placeholder}</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                mode="single"
                                selected={field.value ? new Date(field.value) : undefined}
                                onSelect={(date) => {
                                    if (date) {
                                        // Simpan dalam format string YYYY-MM-DD untuk kompatibilitas form
                                        field.onChange(format(date, "yyyy-MM-dd"));
                                    }
                                }}
                                autoFocus
                            />
                        </PopoverContent>
                    </Popover>
                    {description && (
                        <p className="text-[0.8rem] text-muted-foreground">{description}</p>
                    )}
                    {error?.message && (
                        <p className="text-[0.8rem] font-medium text-destructive">
                            {error.message}
                        </p>
                    )}
                </div>
            )}
        />
    );
}

// ─── Standalone Filter Date (tanpa react-hook-form) ───────────────────────────
type DatePickerFilterProps = {
    value?: string | null;
    onChange: (value: string | undefined) => void;
    onReset?: () => void;
    placeholder?: string;
    className?: string;
    disabled?: boolean;
};

export function DatePickerFilter({
    value,
    onChange,
    onReset,
    placeholder = "Pilih tanggal",
    className,
    disabled,
}: DatePickerFilterProps) {
    const [open, setOpen] = React.useState(false);
    const isActive = value !== undefined && value !== null && value !== "";

    return (
        <div className={cn("relative", className)}>
            <Popover open={open} onOpenChange={setOpen} modal={true}>
                <PopoverTrigger asChild>
                    <Button
                        variant={isActive ? "default" : "outline"}
                        role="combobox"
                        aria-expanded={open}
                        disabled={disabled}
                        className={cn("w-full justify-between border-border shadow-none h-9 text-xs font-medium")}
                    >
                        <span className="flex min-w-0 items-center truncate">
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                            {isActive ? (
                                <span>{format(new Date(value!), "PPP")}</span>
                            ) : (
                                <span className="text-muted-foreground">{placeholder}</span>
                            )}
                        </span>
                        <span className="flex shrink-0 items-center">
                            {isActive && onReset ? (
                                <X
                                    className="h-4 w-4 cursor-pointer opacity-70 transition-opacity hover:opacity-100"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onReset();
                                        setOpen(false);
                                    }}
                                />
                            ) : (
                                <ChevronDown className="ml-2 h-4 w-4 opacity-50" />
                            )}
                        </span>
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                        mode="single"
                        selected={isActive ? new Date(value!) : undefined}
                        onSelect={(date) => {
                            if (date) {
                                onChange(format(date, "yyyy-MM-dd"));
                                setOpen(false);
                            }
                        }}
                        autoFocus
                    />
                </PopoverContent>
            </Popover>
        </div>
    );
}
