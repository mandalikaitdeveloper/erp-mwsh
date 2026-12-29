import type { UseFormReturn } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity, formatQuantityWithUnit } from "@/lib/utils";
import { SPLIT_MAX_PARTS, remainingOf, type SplitFormLine, type SplitFormValues } from "../split-form.schema";

interface SplitLineTableProps {
    form: UseFormReturn<SplitFormValues>;
    lines: readonly SplitFormLine[];
    /** A send is running or its answer is unknown: the inputs stay as they are. */
    disabled: boolean;
    onAddPart: () => void;
    onRemovePart: (partIndex: number) => void;
}

/**
 * The quantity table of Pisah Draft (ui.md, BR11): "Awal", "Draft asal" (what stays), one column per part, and the live "Sisa".
 * A "Sisa" that is not 0 shows in `destructive` text. Display only: the server decides (FS01).
 */
export function SplitLineTable({ form, lines, disabled, onAddPart, onRemovePart }: SplitLineTableProps) {
    const partCount = lines[0]?.parts.length ?? 1;
    const step = lines.some((line) => !line.whole) ? "0.01" : "1";
    return (
        <section aria-label="Pembagian baris" className="flex flex-col gap-3">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Awal</TableHead>
                        <TableHead className="text-right">Draft asal</TableHead>
                        {Array.from({ length: partCount }, (_, part) => (
                            <TableHead key={part} className="text-right">
                                <span className="inline-flex items-center justify-end gap-1">
                                    Bagian {part + 1}
                                    {partCount > 1 && (
                                        <Button type="button" variant="ghost" size="icon" className="size-6" disabled={disabled}
                                            aria-label={`Keluarkan Bagian ${part + 1}`} onClick={() => onRemovePart(part)}>
                                            <X aria-hidden className="size-3.5" />
                                        </Button>
                                    )}
                                </span>
                            </TableHead>
                        ))}
                        <TableHead className="text-right">Sisa</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {lines.map((line, index) => {
                        const remaining = remainingOf(line);
                        return (
                            <TableRow key={line.line_slug}>
                                <TableCell className="font-medium">{line.label}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatQuantityWithUnit(line.original, line.unit)}</TableCell>
                                <TableCell className="min-w-28">
                                    <InputForm name={`lines.${index}.keep`} control={form.control} type="number" min={0} step={step} inputMode="decimal"
                                        className="text-right tabular-nums" disabled={disabled} aria-label={`Draft asal ${line.label}`} />
                                </TableCell>
                                {line.parts.map((_, part) => (
                                    <TableCell key={part} className="min-w-28">
                                        <InputForm name={`lines.${index}.parts.${part}`} control={form.control} type="number" min={0} step={step} inputMode="decimal"
                                            className="text-right tabular-nums" disabled={disabled} aria-label={`Bagian ${part + 1} ${line.label}`} />
                                    </TableCell>
                                ))}
                                <TableCell className="text-right tabular-nums">
                                    <span data-testid={`sisa-${line.line_slug}`} className={remaining === 0 ? "text-foreground" : "font-semibold text-destructive"}>
                                        {formatQuantity(remaining)}
                                    </span>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
            <div>
                <Button type="button" variant="ghost" size="sm" disabled={disabled || partCount >= SPLIT_MAX_PARTS} onClick={onAddPart}>
                    <Plus aria-hidden /> Tambah Bagian
                </Button>
            </div>
        </section>
    );
}
