/**
 * Escapes `%`, `_`, and `\` so a search term matches literally in a LIKE or ILIKE pattern.
 * The query must add `ESCAPE '\\'`.
 */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);
