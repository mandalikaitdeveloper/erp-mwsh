import { type ConventionRule } from "./_shared.js";
import { r002 } from "./r002-log-activity.js";
import { r003 } from "./r003-transaction.js";
import { r004 } from "./r004-api-response.js";
import { r005 } from "./r005-schema-dto.js";
import { r006 } from "./r006-route-default-export.js";
import { r007 } from "./r007-single-mutation-catch.js";

export const rules: ConventionRule[] = [r002, r003, r004, r005, r006, r007];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
