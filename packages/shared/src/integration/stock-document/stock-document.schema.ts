import { z } from "zod";
import { IntegrationStockDocumentKindEnumSchema } from "../../enums.js";
import { integrationOutletCode } from "../catalog/catalog.schema.js";

// Limits of one document (docs/modules/integration/stock-document/README.md BR16).
export const INTEGRATION_STOCK_DOCUMENT_MAX_LINES = 200;
// Same bound as the FG adjust qty: it keeps fg_stocks.qty inside a 32-bit integer.
const MAX_LINE_QTY = 1_000_000_000;

const text = (field: string, max: number) =>
  z.string().trim().min(1, `${field} wajib diisi`).max(max, `${field} maksimal ${max} karakter`);

// Unknown keys are stripped at every depth (BR15): z.object, never strict.
const PartSchema = z.object({
  index: z.number().int().min(1, "part.index minimal 1"),
  count: z.number().int().min(1, "part.count minimal 1").max(10_000, "part.count maksimal 10000"),
}).superRefine((part, ctx) => {
  if (part.index > part.count) {
    ctx.addIssue({ code: "custom", path: ["index"], message: "part.index tidak boleh melebihi part.count" });
  }
});

const SourceSchema = z.object({
  system: text("source.system", 100).optional(),
  brand: text("source.brand", 100).optional(),
  device_id: text("source.device_id", 100).optional(),
  actor: text("source.actor", 100).optional(),
});

// Only an outlet; a warehouse document answers 422 (BR4). The outlet code is the key, not the slug.
const LocationSchema = z.object({
  type: z.literal("outlet", "location.type harus outlet"),
  code: integrationOutletCode("location.code"),
});

const RefSchema = z.object({
  type: text("ref.type", 50).optional(),
  id: text("ref.id", 100).optional(),
  number: text("ref.number", 100).optional(),
});

// Only fg_code and qty change a balance; the other line fields are stored as information.
const LineSchema = z.object({
  movement_id: z.uuid("movement_id harus UUID"),
  fg_code: text("fg_code", 100),
  qty: z.number().int("qty harus bilangan bulat")
    .min(-MAX_LINE_QTY, "qty minimal -1.000.000.000").max(MAX_LINE_QTY, "qty maksimal 1.000.000.000"),
  qty_before: z.number().int().optional(),
  qty_after: z.number().int().optional(),
  unit_price: z.number().int().optional(),
  discount: z.number().int().optional(),
  reason: text("reason", 50).optional(),
  flags: z.array(text("flag", 50)).max(10, "flags maksimal 10").optional(),
  refund_of_movement_id: z.uuid("refund_of_movement_id harus UUID").optional(),
  expected_qty: z.number().int().optional(),
});

const TenderSchema = z.object({
  method: text("tender.method", 30),
  amount: z.number().int(),
});

const LinesSchema = z.array(LineSchema)
  .min(1, "lines minimal 1 baris")
  .max(INTEGRATION_STOCK_DOCUMENT_MAX_LINES, `lines maksimal ${INTEGRATION_STOCK_DOCUMENT_MAX_LINES} baris`)
  .superRefine((lines, ctx) => {
    // A UUID is case-insensitive: "A…" and "a…" are the same movement_id.
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const key = line.movement_id.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", path: [index, "movement_id"], message: "movement_id tidak boleh berulang dalam satu dokumen" });
      }
      seen.add(key);
    });
  });

export const RequestIntegrationStockDocumentSchema = z.object({
  document_id: z.uuid("document_id harus UUID"),
  kind: IntegrationStockDocumentKindEnumSchema,
  part: PartSchema.optional(),
  source: SourceSchema.optional(),
  location: LocationSchema,
  // Kept as the sent string so the request hash is stable; the service derives the period from it.
  occurred_at: z.iso.datetime({ offset: true, message: "occurred_at harus ISO-8601 date-time dengan zona waktu" }),
  recorded_at: z.iso.datetime({ offset: true, message: "recorded_at harus ISO-8601 date-time dengan zona waktu" }).optional(),
  ref: RefSchema.optional(),
  lines: LinesSchema,
  tenders: z.array(TenderSchema).max(20, "tenders maksimal 20").optional(),
  customer_ref: text("customer_ref", 100).nullable().optional(),
});
export type RequestIntegrationStockDocumentDTO = z.infer<typeof RequestIntegrationStockDocumentSchema>;

export const INTEGRATION_STOCK_DOCUMENT_RESULT = ["applied", "replayed"] as const;

// movement_ids lists the line ids in line order, also for lines with a zero delta.
export const ResponseIntegrationStockDocumentSchema = z.object({
  document_id: z.uuid(),
  status: z.enum(INTEGRATION_STOCK_DOCUMENT_RESULT),
  movement_ids: z.array(z.uuid()),
}).strict();
export type ResponseIntegrationStockDocumentDTO = z.infer<typeof ResponseIntegrationStockDocumentSchema>;
