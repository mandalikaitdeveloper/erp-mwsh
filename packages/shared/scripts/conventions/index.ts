import { type ConventionRule } from "./_shared.js";
import { r009 } from "./r009-no-coerce.js";
import { r005 } from "./r005-schema-dto.js";

export const rules: ConventionRule[] = [r005, r009];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
