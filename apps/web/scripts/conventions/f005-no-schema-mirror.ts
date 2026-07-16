import { SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule, type Violation, schemaFiles } from "./_shared.js";

const DTO_PAIR_NAME = /^(Request|Response|Query|Param)[A-Z][A-Za-z]*Schema$/;

export const f005: ConventionRule = {
    id: "F005",
    severity: "warn",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of schemaFiles(project)) {
            for (const d of sf.getVariableDeclarations()) {
                if (!d.isExported() || !DTO_PAIR_NAME.test(d.getName())) continue;
                const init = d.getInitializer();
                if (!init) continue;
                const call = init.asKind(SyntaxKind.CallExpression);
                if (!call) continue;
                // Direct `z.object(...)`/`z.array(...)` etc — not `.extend()` chained
                // onto an imported base schema.
                if (call.getExpression().getText().startsWith("z.")) {
                    violations.push({
                        rule: "F005",
                        severity: "warn",
                        file: sf.getFilePath().replace(`${process.cwd()}/`, ""),
                        line: d.getStartLineNumber(),
                        message: `'${d.getName()}' is defined locally with z.object(...) instead of imported from @erp/shared (SP4 migration debt — see frontend-schema-dto)`,
                    });
                }
            }
        }
        return violations;
    },
};
