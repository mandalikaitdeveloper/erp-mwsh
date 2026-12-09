import { z } from "zod";

export interface ListSearchOptions {
    /** Keys that hold text: a number from the URL (`123`, parsed JSON) is read back as text for these keys. */
    textKeys?: readonly string[];
    /** Values for a missing or invalid key, used before the schema default. */
    defaults?: Record<string, unknown>;
}

// The one lenient search helper for every validateSearch (ADR 0026 §4, FD04).
// A key that fails the schema is removed, so its default applies and the valid keys stay.
// A key the schema does not know is dropped. The caller sets the unset keys itself when a parent route merges its raw search (A16).
// It throws only when the defaults alone do not parse.
export function parseListSearch<T extends z.ZodType>(schema: T, search: Record<string, unknown>, options: ListSearchOptions = {}): z.output<T> {
    const textKeys = options.textKeys ?? [];
    const defaults = options.defaults ?? {};
    const known = schema instanceof z.ZodObject ? Object.keys(schema.shape) : null;
    let candidate = Object.fromEntries(
        Object.entries(search)
            .filter(([key, value]) => value !== undefined && (known === null || known.includes(key)))
            .map(([key, value]) => [key, textKeys.includes(key) && typeof value === "number" ? String(value) : value]),
    );
    for (;;) {
        const result = schema.safeParse({ ...defaults, ...candidate });
        if (result.success) return result.data;
        const invalid = new Set(
            result.error.issues.flatMap((issue) => {
                const key = issue.path[0];
                return typeof key === "string" && key in candidate ? [key] : [];
            }),
        );
        // A failure on a key that the candidate does not hold would loop for ever: the defaults must parse.
        if (invalid.size === 0) return schema.parse(defaults);
        candidate = Object.fromEntries(Object.entries(candidate).filter(([key]) => !invalid.has(key)));
    }
}
