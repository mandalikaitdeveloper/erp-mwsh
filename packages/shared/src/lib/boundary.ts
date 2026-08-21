import { z } from "zod";

/**
 * Explicit boundary transforms — replacements for the banned `z.coerce.*`.
 *
 * These are NOT silent coercion: every transform rejects invalid input with a
 * clear error instead of letting `z.coerce` swallow it. They are the single
 * source of truth for "string boundary → strict type" conversions in
 * `@erp/shared` schemas.
 *
 * - `zDate`: wire responses/queries carry dates as ISO strings OR native `Date`
 *   (backend mappers/tests); output is always a `Date`.
 * - `zQueryNumber`: URL query/param and CSV cell values arrive as strings, but
 *   application state and validated DTOs already hold numbers — accept both,
 *   output number, reject non-numeric. JSON request bodies use strict z.number().
 * - `zQueryBool`: URL booleans arrive as `"true"`/`"false"` strings.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

const wireDate = z.string().trim().superRefine((value, ctx) => {
  const dateOnly = DATE_ONLY.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (isValidCalendarDate(year, month, day)) return;
  } else {
    const timestamp = ISO_TIMESTAMP.exec(value);
    if (
      timestamp &&
      isValidCalendarDate(Number(timestamp[1]), Number(timestamp[2]), Number(timestamp[3])) &&
      Number.isFinite(new Date(value).getTime())
    ) return;
  }
  ctx.addIssue({ code: "custom", message: "Tanggal tidak valid" });
}).transform((value) => new Date(value));

export const zDate = z
  .union([z.date(), wireDate])
  .refine((d) => Number.isFinite(d.getTime()), { message: "Tanggal tidak valid" });

export const zQueryNumber = z
  .union([
    z.number(),
    z.string()
      .trim()
      .regex(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/, "Harus berupa angka")
      .transform(Number),
  ])
  .pipe(z.number().finite("Harus berupa angka"));

export const zQueryBool = z.preprocess(
  (v) => (v === "true" ? true : v === "false" ? false : v),
  z.boolean(),
);
