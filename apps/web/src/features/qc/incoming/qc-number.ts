/** The field error of a number that the form cannot read (ui.md → Forms). */
export const QC_NUMBER_MESSAGE = "Isi dengan angka, misalnya 1.200";

/**
 * Reads a number as an Indonesian user types it: `.` groups thousands and `,` starts the decimals. `1.2` gives null,
 * because it can mean 1,2 or a part of 1.200. `formatQuantity` writes the same format. UX only: the server checks the
 * value again (FA01).
 */
export function parseQCNumber(text: string, decimals = 0): number | null {
  const match = /^(\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d+))?$/.exec(text.trim());
  const fraction = match?.[2] ?? "";
  if (!match?.[1] || fraction.length > decimals) return null;
  return Number(`${match[1].replace(/\./g, "")}.${fraction || "0"}`);
}
