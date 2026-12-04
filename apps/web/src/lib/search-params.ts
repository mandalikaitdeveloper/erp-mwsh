import type { z } from "zod";

export interface SearchFieldOptions {
  /** Keys that hold text: a number from the URL (`123`, parsed JSON) is read back as text for these keys. */
  textKeys?: readonly string[];
  /** Values for a missing or invalid field, used before the schema default. */
  defaults?: Record<string, unknown>;
}

/**
 * Parses URL search values field by field. The router passes values as parsed JSON, so a number-like text arrives as a number.
 * A field that fails is removed, so its default applies and its valid siblings stay. Unknown keys are dropped.
 * The caller sets the unset keys itself when a parent route merges its raw search (A16).
 */
export function parseSearchFieldByField<Schema extends z.ZodObject>(
  schema: Schema,
  raw: Record<string, unknown>,
  options: SearchFieldOptions = {},
): z.output<Schema> {
  const textKeys = options.textKeys ?? [];
  const defaults = options.defaults ?? {};
  const known = Object.keys(schema.shape);
  let candidate = Object.fromEntries(
    Object.entries(raw)
      .filter(([key, value]) => known.includes(key) && value !== undefined)
      .map(([key, value]) => [key, textKeys.includes(key) && typeof value === "number" ? String(value) : value]),
  );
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
