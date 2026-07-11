import {
    type ConventionRule,
    type Violation,
    schemaFiles,
    violation,
} from "./_shared.js";

// R005 — every exported `XSchema` const has a matching exported `XDTO` type,
// and no derived RequestCreate*/RequestUpdate* variants are exported (IRON LAW).
export const r005: ConventionRule = {
    id: "R005",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of schemaFiles(project)) {
            const exportedConsts = sf
                .getVariableDeclarations()
                .filter((d) => d.isExported());
            const dtoNames = new Set(
                sf
                    .getTypeAliases()
                    .filter((t) => t.isExported())
                    .map((t) => t.getName()),
            );

            for (const decl of exportedConsts) {
                const name = decl.getName();
                if (/^(RequestCreate|RequestUpdate)/.test(name)) {
                    violations.push(
                        violation(
                            "R005",
                            "error",
                            decl,
                            `Dilarang ekspor varian derived '${name}' (IRON LAW: consumer pakai .partial()/.pick())`,
                        ),
                    );
                    continue;
                }
                if (name.endsWith("Schema")) {
                    const dto = name.replace(/Schema$/, "DTO");
                    if (!dtoNames.has(dto)) {
                        violations.push(
                            violation(
                                "R005",
                                "error",
                                decl,
                                `Schema '${name}' wajib punya 'export type ${dto} = z.input<typeof ${name}>'`,
                            ),
                        );
                    }
                }
            }
        }
        return violations;
    },
};
