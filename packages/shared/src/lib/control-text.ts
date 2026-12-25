/**
 * A user value for a stored reason, a log line, or a label: every Unicode control character (`\p{Cc}`: the C0 and C1 ranges, also
 * U+0085) and the line and paragraph separators (U+2028, U+2029) go (S26, L139). The delete request schema and the Purchase log
 * labels use this one rule, so the validation and the log sanitizer cannot differ.
 */
export const CONTROL_TEXT = /[\p{Cc}\u2028\u2029]/gu;

export const withoutControlText = (value: string): string => value.replace(CONTROL_TEXT, "");

/**
 * The length that a reason schema bounds: the control text goes first, then the trim (the schema pipe of the delete reason and
 * of the Tolak reason). A textarea counts this length, not the raw text, so a pasted line break does not cost a character.
 */
export const normalizedTextLength = (value: string): number => withoutControlText(value).trim().length;
