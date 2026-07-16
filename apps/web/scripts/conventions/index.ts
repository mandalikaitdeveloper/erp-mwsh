import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";

export const rules: ConventionRule[] = [f001, f002];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
