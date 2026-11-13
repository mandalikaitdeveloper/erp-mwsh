import { z } from "zod";
import { RequestRmWorkOrderSaveSchema } from "@erp/shared/forecast/rm/work-order.schema";

export const WorkOrderFormSchema = RequestRmWorkOrderSaveSchema.pick({ work_order_quantity: true }).extend({
    work_order_quantity: z.string()
        .trim()
        .min(1, "Masukkan kuantitas Work Order.")
        .transform(Number)
        .pipe(RequestRmWorkOrderSaveSchema.shape.work_order_quantity),
});

export type WorkOrderFormInput = z.input<typeof WorkOrderFormSchema>;
export type WorkOrderFormValues = z.output<typeof WorkOrderFormSchema>;
