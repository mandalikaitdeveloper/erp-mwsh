import type { z } from "zod";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import {
  QueryItemIssuanceEntrySchema,
  QueryItemIssuanceRekapSchema,
  QueryItemIssuanceSchema,
} from "@erp/shared/item/issuance/issuance.schema";

// The `validateSearch` functions of the item issuance routes. The router passes URL values as parsed JSON, so a
// number-like text (`123`) arrives as a number. Each field falls back to its default when its value is invalid
// (BR20, AC28). Unknown keys are dropped.

// The router merges the raw search of a parent route without validateSearch into the child result.
// Every key is set to undefined here, so an invalid value never survives as the raw value (A16).
function unsetKeys(schema: z.ZodObject) {
  return Object.fromEntries(Object.keys(schema.shape).map((key) => [key, undefined]));
}

const TEXT_KEYS = ["search", "channel_code"] as const;

function withTextValues(raw: Record<string, unknown>): Record<string, unknown> {
  const next = { ...raw };
  for (const key of TEXT_KEYS) {
    if (typeof next[key] === "number") next[key] = String(next[key]);
  }
  return next;
}

// A field that fails is removed, and the schema (or the default) then applies to that field.
function parseFieldByField<Schema extends z.ZodObject>(schema: Schema, raw: Record<string, unknown>, defaults: Record<string, unknown> = {}): z.output<Schema> {
  const known = Object.keys(schema.shape);
  let candidate = Object.fromEntries(Object.entries(withTextValues(raw)).filter(([key]) => known.includes(key)));
  for (;;) {
    const parsed = schema.safeParse({ ...defaults, ...candidate });
    if (parsed.success) return parsed.data;
    const invalid = parsed.error.issues.flatMap((issue) => {
      const key = issue.path[0];
      return typeof key === "string" && key in candidate ? [key] : [];
    });
    // A failure on a key that the candidate does not hold would loop for ever: the defaults must parse.
    if (invalid.length === 0) return schema.parse(defaults);
    candidate = Object.fromEntries(Object.entries(candidate).filter(([key]) => !invalid.includes(key)));
  }
}

/** Tab "Per Periode". An invalid or missing period stays undefined: the server applies the 7-month default (BR10). */
export function validateIssuanceListSearch(raw: Record<string, unknown>) {
  return { ...unsetKeys(QueryItemIssuanceSchema), ...parseFieldByField(QueryItemIssuanceSchema, raw) } as z.output<typeof QueryItemIssuanceSchema>;
}

/** Tab "Rekap Bulanan". An invalid or missing month is the latest closed period (BR10). */
export function validateIssuanceRekapSearch(raw: Record<string, unknown>) {
  const { year, month } = latestClosedPeriod();
  return { ...unsetKeys(QueryItemIssuanceRekapSchema), ...parseFieldByField(QueryItemIssuanceRekapSchema, raw, { year, month }) } as z.output<typeof QueryItemIssuanceRekapSchema>;
}

/** Catat page: an item and a period, all optional. Year and month are valid together or both dropped. */
export function validateIssuanceCatatSearch(raw: Record<string, unknown>): Partial<z.output<typeof QueryItemIssuanceEntrySchema>> {
  const parsed = parseFieldByField(QueryItemIssuanceEntrySchema.partial(), raw);
  const hasPeriod = parsed.year !== undefined && parsed.month !== undefined;
  return { item_id: parsed.item_id, year: hasPeriod ? parsed.year : undefined, month: hasPeriod ? parsed.month : undefined };
}
