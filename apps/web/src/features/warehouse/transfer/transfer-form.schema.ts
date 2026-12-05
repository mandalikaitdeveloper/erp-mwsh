import { z } from "zod";
import { MovementEntityTypeEnumSchema } from "@erp/shared/enums";
import type { RequestStockTransferDTO, StockTransferConditionEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { RequestStockTransferSchema, StockTransferLineInputSchema, validateStockTransferLines } from "@erp/shared/warehouse/transfer/transfer.schema";
import { StockNotesSchema, StockSlugSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { OUTLET_CONDITION_NOT_TRANSFERABLE } from "../item-stock/outlet/outlet-messages";

export const TransferFormSchema = RequestStockTransferSchema.omit({ idempotency_key: true }).extend({
  entity_type: MovementEntityTypeEnumSchema,
  source_warehouse_slug: z.string().trim().min(1, "Pilih gudang asal").pipe(StockSlugSchema),
  destination_warehouse_slug: z.string().trim().min(1, "Pilih gudang tujuan").pipe(StockSlugSchema),
  // Form-only (never sent): the value of the "Tujuan" select, `warehouse:<slug>` or `outlet:<slug>`. A Gudang and an outlet may share one slug.
  destination: z.string().optional(),
  notes: StockNotesSchema.optional(),
  items: z.array(StockTransferLineInputSchema).min(1, "Minimal 1 baris").max(100, "Maksimal 100 baris"),
}).superRefine((value, ctx) => {
  validateStockTransferLines(value, ctx);
  // An outlet may have the slug of the source Gudang: the two slugs come from two tables.
  if (!value.destination_outlet_slug && value.source_warehouse_slug === value.destination_warehouse_slug) {
    ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: "Gudang asal dan tujuan harus berbeda" });
  }
  if (value.entity_type === "FG") {
    value.items.forEach((item, index) => {
      if (!Number.isInteger(item.qty)) ctx.addIssue({ code: "custom", path: ["items", index, "qty"], message: "Jumlah Finish Good harus bilangan bulat" });
    });
  }
  // BR77: an outlet takes FG items in GOOD only. The form fixes the condition; this check is the fallback (AC148).
  if (value.destination_outlet_slug) {
    if (value.entity_type !== "FG" || value.items.some((item) => (item.stock_condition ?? "GOOD") !== "GOOD")) {
      ctx.addIssue({ code: "custom", path: ["items"], message: OUTLET_CONDITION_NOT_TRANSFERABLE });
    }
  }
});

export type TransferFormValues = z.input<typeof TransferFormSchema>;

export const TRANSFER_REVERSE_ONLY_HINT = "Hanya Reject/Return";
export const TRANSFER_ROUTE_REVERSE_MESSAGE = "Gudang tujuan tidak dipasok dari gudang asal";
export const TRANSFER_ROUTE_NONE_MESSAGE = "Gudang tujuan tidak memiliki rute pasokan dengan gudang asal";
export const TRANSFER_CONDITION_INVALID_MESSAGE = "Kondisi ini tidak bisa ditransfer";

type DestinationRoute = "SUPPLY" | "REVERSE" | undefined;

/** The BR71 route message on "Gudang tujuan" (ui.md S7e Messages): a Good line present, or Reject and Return lines only. */
export function transferRouteMessage(items: ReadonlyArray<{ stock_condition?: StockTransferConditionEnumDTO }>): string {
  return items.some((item) => (item.stock_condition ?? "GOOD") === "GOOD") ? TRANSFER_ROUTE_REVERSE_MESSAGE : TRANSFER_ROUTE_NONE_MESSAGE;
}

/** BR71: a destination on the REVERSE route takes REJECT and RETURN lines only. The route comes from the destination options. The message sits on "Gudang tujuan" (ui.md S7e Messages). */
export function transferFormSchemaForRoute(route: DestinationRoute): typeof TransferFormSchema {
  if (route !== "REVERSE") return TransferFormSchema;
  return TransferFormSchema.superRefine((value, ctx) => {
    if (value.items.some((item) => (item.stock_condition ?? "GOOD") === "GOOD")) {
      ctx.addIssue({ code: "custom", path: ["destination_warehouse_slug"], message: transferRouteMessage(value.items) });
    }
  });
}

/** An outlet destination goes as `destination_outlet_slug` alone: each end is a Warehouse or an outlet, never both (BR77). */
export function toTransferRequest(values: TransferFormValues): Omit<RequestStockTransferDTO, "idempotency_key"> {
  const { destination_warehouse_slug, destination_outlet_slug, destination: _formOnly, ...rest } = TransferFormSchema.parse(values);
  return destination_outlet_slug ? { ...rest, destination_outlet_slug } : { ...rest, destination_warehouse_slug };
}

export type TransferDestinationKind = "warehouse" | "outlet";

/** The value of one "Tujuan" option. The kind keeps a Gudang and an outlet with one slug apart. */
export function destinationOptionValue(kind: TransferDestinationKind, slug: string): string {
  return `${kind}:${slug}`;
}

/** The kind and the slug of a "Tujuan" value. A value with no known kind gives `undefined`. */
export function parseDestinationOptionValue(value: string | undefined): { kind: TransferDestinationKind; slug: string } | undefined {
  if (!value) return undefined;
  const split = value.indexOf(":");
  const kind = value.slice(0, split);
  const slug = value.slice(split + 1);
  return split > 0 && slug && (kind === "warehouse" || kind === "outlet") ? { kind, slug } : undefined;
}
