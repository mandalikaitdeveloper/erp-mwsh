import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSetAtom } from "jotai";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import { errorAtom } from "@/shared/store";
import {
    CorrectionsFormSchema,
    toCorrectionsRequest,
    type CorrectionsFormValues,
} from "@/features/prodev/recommendation-form.schema";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { useActionProdevProjection } from "@/features/prodev/use.projection";

interface Props {
    id: string;
    rows: ResponseProdevRecommendationDTO[];
    onClose: () => void;
    /** A row changed under the user: the caller reloads the list. */
    onConflict: () => void;
}

/** Bulk target per component item. An empty target clears the correction. Each row sends the version it read (BR10). */
export function CorrectionsDialog({ id, rows, onClose, onConflict }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const { saveCorrections } = useActionProdevProjection();
    const form = useForm<CorrectionsFormValues>({
        resolver: zodResolver(CorrectionsFormSchema),
        defaultValues: {
            rows: rows.map((row) => ({
                item_id: row.item_id,
                sku: row.sku,
                name: row.name,
                quantity: row.correction?.quantity == null ? "" : String(row.correction.quantity),
                reason: row.correction?.reason ?? "",
                version: row.correction?.version ?? 0,
            })),
        },
    });
    const { fields } = useFieldArray({ control: form.control, name: "rows" });

    const submit = form.handleSubmit(async (values) => {
        try {
            await saveCorrections.mutateAsync({ id, body: toCorrectionsRequest(values) });
            onClose();
        } catch (error) {
            if (error instanceof ApiClientError && error.status === 409) {
                setErrorToast({ message: error.message });
                onConflict();
                onClose();
                return;
            }
            const handled = handleApiFormError(error, form.setError, {
                onUnmappedIssue: (message) => setErrorToast({ message }),
            });
            if (!handled) setErrorToast({ message: toastMessage(error, "Gagal menyimpan koreksi") });
        }
    });

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>Bulk koreksi</DialogTitle>
                    <DialogDescription>
                        Target menggantikan kebutuhan proyeksi plus safety. Kosongkan target untuk menghapus koreksi.
                    </DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <div className="max-h-[50vh] overflow-y-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>SKU</TableHead>
                                    <TableHead>Nama</TableHead>
                                    <TableHead className="w-40">Target</TableHead>
                                    <TableHead>Alasan</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {fields.map((field, index) => (
                                    <TableRow key={field.id}>
                                        <TableCell className="align-top text-sm font-bold">{field.sku}</TableCell>
                                        <TableCell className="align-top text-sm">{field.name}</TableCell>
                                        <TableCell className="align-top">
                                            <InputForm
                                                name={`rows.${index}.quantity`}
                                                control={form.control}
                                                inputMode="decimal"
                                                autoComplete="off"
                                                aria-label={`Target ${field.sku}`}
                                                error={form.formState.errors.rows?.[index]?.quantity}
                                            />
                                        </TableCell>
                                        <TableCell className="align-top">
                                            <InputForm
                                                name={`rows.${index}.reason`}
                                                control={form.control}
                                                autoComplete="off"
                                                aria-label={`Alasan ${field.sku}`}
                                                error={form.formState.errors.rows?.[index]?.reason}
                                            />
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>
                            Batal
                        </Button>
                        <Button type="submit" size="sm" disabled={saveCorrections.isPending}>
                            {saveCorrections.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
