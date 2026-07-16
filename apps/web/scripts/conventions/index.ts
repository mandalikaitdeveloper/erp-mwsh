import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";
import { f003 } from "./f003-component-line-limit.js";

export const rules: ConventionRule[] = [f001, f002, f003];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
