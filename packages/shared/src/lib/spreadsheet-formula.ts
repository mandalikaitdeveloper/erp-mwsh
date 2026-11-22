// A spreadsheet (Excel, Google Sheets with USER_ENTERED) reads a cell that starts with one of these
// characters as a formula. A leading apostrophe is refused too: it hides the escape of a stored value.
const SPREADSHEET_FORMULA_PREFIX = /^['=+\-@\t\r]/;

export function startsWithSpreadsheetFormula(value: string): boolean {
  return SPREADSHEET_FORMULA_PREFIX.test(value);
}
