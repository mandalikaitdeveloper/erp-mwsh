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
import { formatLaunchPeriod } from "@/features/prodev/prodev.labels";
import {
    toWorkOrderRequest,
    WorkOrderFormSchema,
    type WorkOrderFormValues,
    type WorkOrderPeriod,
} from "@/features/prodev/recommendation-form.schema";
import { toastMessage } from "@/features/prodev/prodev.errors";
import { useFormProdevWorkOrder } from "@/features/prodev/use.projection";

interface Props {
    id: string;
    rows: ResponseProdevRecommendationDTO[];
    period: WorkOrderPeriod;
    onClose: () => void;
    /** A row changed under the user: the caller reloads the list. */
    onConflict: () => void;
}

/** The DRAFT Work Order of the item in the chosen period that the user read, if any (BR11). */
const draftOf = (row: ResponseProdevRecommendationDTO, period: WorkOrderPeriod) =>
    row.work_orders.find((wo) => wo.status === "DRAFT" && wo.month === period.month && wo.year === period.year);

/**
 * Draft Work Orders for the selected component items. The dialog mounts per open, so the hook holds one
 * `idempotency_key` per open (FS10, S11). A new row starts at the recommendation; an existing
 * draft starts at its quantity and sends its id and version back.
 */
export function WorkOrderDialog({ id, rows, period, onClose, onConflict }: Props) {
    const setErrorToast = useSetAtom(errorAtom);
    const upsert = useFormProdevWorkOrder(true);
    const form = useForm<WorkOrderFormValues>({
        resolver: zodResolver(WorkOrderFormSchema),
        defaultValues: {
            rows: rows.map((row) => {
                const draft = draftOf(row, period);
                return {
                    item_id: row.item_id,
                    sku: row.sku,
                    name: row.name,
                    quantity: String(draft?.quantity ?? row.recommendation_quantity),
                    expected_work_order_id: draft?.id ?? null,
                    expected_version: draft?.version ?? null,
                };
            }),
        },
    });
    const { fields } = useFieldArray({ control: form.control, name: "rows" });

    const submit = form.handleSubmit(async (values) => {
        try {
            await upsert.mutateAsync({ id, body: toWorkOrderRequest(values, period) });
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
            if (!handled) setErrorToast({ message: toastMessage(error, "Gagal menyimpan draft Work Order") });
        }
    });

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Buat Draft WO</DialogTitle>
                    <DialogDescription>{`Periode WO ${formatLaunchPeriod(period.month, period.year)}`}</DialogDescription>
                </DialogHeader>
                <Form methods={form} onSubmit={submit} className="flex flex-col gap-4">
                    <div className="max-h-[50vh] overflow-y-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>SKU</TableHead>
                                    <TableHead>Nama</TableHead>
                                    <TableHead className="w-44">Kuantitas</TableHead>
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
                                                aria-label={`Kuantitas ${field.sku}`}
                                                error={form.formState.errors.rows?.[index]?.quantity}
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
                        <Button type="submit" size="sm" disabled={upsert.isPending}>
                            {upsert.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
