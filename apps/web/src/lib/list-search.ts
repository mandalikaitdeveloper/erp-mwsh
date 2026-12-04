import type { z } from "zod";

// Parses list search params (ADR 0026 §4). A key that fails the schema falls back to its default;
// the valid keys stay. When that still fails, the whole search takes the schema defaults.
export function parseListSearch<T extends z.ZodType>(schema: T, search: Record<string, unknown>): z.output<T> {
    let kept = search;
    while (true) {
        const result = schema.safeParse(kept);
        if (result.success) return result.data;
        const invalidKeys = new Set<PropertyKey>(result.error.issues.map((issue) => issue.path[0]));
        const next = Object.fromEntries(Object.entries(kept).filter(([key]) => !invalidKeys.has(key)));
        if (Object.keys(next).length === Object.keys(kept).length) return schema.parse({});
        kept = next;
    }
}
