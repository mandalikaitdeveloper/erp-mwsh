// A spreadsheet (Excel, Google Sheets with USER_ENTERED) reads a cell that starts with one of these
// characters as a formula. A leading apostrophe is refused too: it hides the escape of a stored value.
const SPREADSHEET_FORMULA_PREFIX = /^['=+\-@\t\r]/;

export function startsWithSpreadsheetFormula(value: string): boolean {
  return SPREADSHEET_FORMULA_PREFIX.test(value);
}

// Escape for a cell a spreadsheet parses (Google Sheets USER_ENTERED, CSV opened in Excel): a leading
// apostrophe makes the cell plain text. A plain number such as "-5" stays a number, and a cell that already
// starts with an apostrophe is not escaped twice.
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+(?:\.\d+)?$/;

export function escapeSpreadsheetFormula(text: string): string {
  return FORMULA_LEAD.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
}
