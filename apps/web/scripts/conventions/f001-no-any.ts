import { SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule, type Violation, violation } from "./_shared.js";

export const f001: ConventionRule = {
    id: "F001",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of project.getSourceFiles()) {
            const path = sf.getFilePath();
            if (!path.includes("/src/features/")) continue;
            if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) continue;
            sf.forEachDescendant((node) => {
                if (node.getKind() === SyntaxKind.AnyKeyword) {
                    violations.push(
                        violation(
                            "F001",
                            "error",
                            node,
                            "Explicit `any` type — use a specific type or narrow via type guard/Schema.parse",
                        ),
                    );
                }
            });
        }
        return violations;
    },
};
