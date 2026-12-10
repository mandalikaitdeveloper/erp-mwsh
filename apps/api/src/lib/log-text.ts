// S26: user text in an activity log line must not hold a control character, because a line break forges a log line.
// Business-agnostic helper: any module that writes user text into a log description imports it from here.
export const withoutControlChars = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");
