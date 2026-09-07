import { Project, type SourceFile } from "ts-morph";
import type { ConventionRule, Violation } from "./_shared.js";

const schemaFiles = (project: Project): SourceFile[] =>
  project.getSourceFiles().filter((file) =>
    file.getFilePath().endsWith(".schema.ts"),
  );

const violation = (file: SourceFile, line: number, message: string): Violation => ({
  rule: "R005",
  severity: "error",
  file: file.getFilePath().replace(`${process.cwd()}/`, ""),
  line,
  message,
});

export const r005: ConventionRule = {
  id: "R005",
  severity: "error",
  check: (project) => {
    const violations: Violation[] = [];
    for (const file of schemaFiles(project)) {
      const dtoNames = new Set(
        file.getTypeAliases().filter((type) => type.isExported()).map((type) => type.getName()),
      );
      for (const declaration of file.getVariableDeclarations().filter((decl) => decl.isExported())) {
        const name = declaration.getName();
        if (!name.endsWith("Schema")) continue;
        const dtoName = name.replace(/Schema$/, "DTO");
        if (!dtoNames.has(dtoName)) {
          violations.push(violation(
            file,
            declaration.getStartLineNumber(),
            `Schema '${name}' wajib punya export type ${dtoName}`,
          ));
        }
      }
    }
    return violations;
  },
};
