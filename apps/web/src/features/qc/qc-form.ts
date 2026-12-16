import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";

// Maps a wire issue path (for example "count_items.0.reason") to a form field, or null.
export type QCPathMapper<T extends FieldValues> = (path: string) => FieldPath<T> | null;
export type QCIssue = { path: ReadonlyArray<PropertyKey> | string; message: string };

const joinPath = (path: QCIssue["path"]): string => (typeof path === "string" ? path : path.map(String).join("."));

// Form rows that become wire items. wireRows[i] is the form row of wire item i, so an issue
// on items.i maps back to the row that the user sees.
export function keepRows<TRow, TItem>(
  rows: readonly TRow[],
  keep: (row: TRow) => boolean,
  toItem: (row: TRow) => TItem,
): { items: TItem[]; wireRows: number[] } {
  const items: TItem[] = [];
  const wireRows: number[] = [];
  rows.forEach((row, index) => {
    if (!keep(row)) return;
    items.push(toItem(row));
    wireRows.push(index);
  });
  return { items, wireRows };
}

// Form rows in the order of the current items, matched by slug. A 409 reload can add, remove, or
// move an item; an input bound by index would then send its value for another item. A row of an
// item that left the list is dropped, so it is never sent. Unchanged rows give the same array.
export function syncRows<TRow>(
  rows: readonly TRow[],
  slugs: readonly string[],
  slugOf: (row: TRow) => string,
  blank: (slug: string) => TRow,
): readonly TRow[] {
  const bySlug = new Map(rows.map((row) => [slugOf(row), row]));
  const next = slugs.map((slug) => bySlug.get(slug) ?? blank(slug));
  return next.length === rows.length && next.every((row, index) => row === rows[index]) ? rows : next;
}

// Optional text: a blank value is left out of the request.
export const optionalText = (value: string | undefined): string | undefined => value?.trim() || undefined;

// A quantity has two decimals; a sum or a difference of floats gets its remainder cut here.
export const round2 = (value: number): number => Math.round(value * 100) / 100;

// Client-side contract issues (shared schema safeParse). Unmapped issues stay visible on root.
export function applyQCIssues<T extends FieldValues>(
  issues: readonly QCIssue[],
  setError: UseFormSetError<T>,
  mapPath: QCPathMapper<T>,
): void {
  const root: string[] = [];
  for (const issue of issues) {
    const field = mapPath(joinPath(issue.path));
    if (field) setError(field, { type: "validate", message: issue.message });
    else root.push(issue.message);
  }
  if (root.length > 0) setError("root", { type: "validate", message: root.join(" ") });
}

// API errors in a dialog: 400/422 details go to their fields through handleApiFormError. Details
// without a form field and every other error (403, 404, 409, 413, 5xx) show on root, in the dialog.
export function showQCApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  mapPath: QCPathMapper<T>,
): void {
  const mapped = new Set<string>();
  const root: string[] = [];
  // handleApiFormError falls back to the raw wire path when mapPath returns null; such a field
  // does not exist in the form, so the message goes to root instead of disappearing.
  const fieldOnly: UseFormSetError<T> = (name, value, options) => {
    if (mapped.has(name)) setError(name, value, options);
    else if (value.message) root.push(value.message);
  };
  const handled = handleApiFormError(error, fieldOnly, {
    mapPath: (path) => {
      const field = mapPath(joinPath(path));
      if (field) mapped.add(field);
      return field;
    },
    onUnmappedIssue: (message) => root.push(message),
  });
  if (!handled) root.push(error instanceof ApiClientError || error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.");
  if (root.length > 0) setError("root", { type: "server", message: root.join(" ") });
}

// Business date default (contract §2): today in Asia/Jakarta, YYYY-MM-DD.
export const todayInJakarta = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(now);
