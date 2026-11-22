/**
 * A deliberate wait for a NEGATIVE proof: the test shows that something does NOT happen (no second command, no commit,
 * no marker change) after the code under test had its chance to do it. A `waitFor` cannot prove an absence, because it
 * returns at the first moment the check holds. Every caller names what must stay unchanged. Never use it to wait for
 * something that must happen: use `waitFor`, `findBy*`, or a controlled promise for that.
 */
export const quietWindow = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
