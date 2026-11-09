import { prodevGroupAbbreviation } from "@erp/shared/prodev/prodev.fields";

/** The reference code up to its first `-`; a code without `-` stays whole (BR24). */
const codePrefix = (code: string): string => {
    const dash = code.indexOf("-");
    return dash < 0 ? code : code.slice(0, dash);
};

/** The suggested code of a new FG: `<reference prefix>-<abbreviation>`, as PW110E-HOL + MAG → PW110E-MAG (BR24). */
export const suggestFgCode = (referenceCode: string, abbreviation: string): string =>
    `${codePrefix(referenceCode)}-${abbreviation}`;

/** The text after the first `-` of a code; null when there is none or it is not a valid abbreviation (BR24). */
export const abbreviationOf = (code: string): string | null => {
    const dash = code.indexOf("-");
    if (dash < 0) return null;
    const parsed = prodevGroupAbbreviation.safeParse(code.slice(dash + 1));
    return parsed.success ? parsed.data : null;
};
