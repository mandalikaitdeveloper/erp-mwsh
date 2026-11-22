import { describe, expect, test } from "bun:test";
import { Node, Project, SyntaxKind } from "ts-morph";

// Rate limits skip under NODE_ENV=test (L190), so a real 429 cannot run here. This test reads the route files
// and proves each costly route registers a rateLimiter middleware, after requirePerm and before validate (M2, S15, S22).
const ROOT = "src/modules/application/warehouse/stock-opname";
const COSTLY: Array<[file: string, method: "get" | "post", path: string]> = [
    ["count/count.route.ts", "get", "/:slug/count-template"],
    ["count/count.route.ts", "post", "/:slug/counts/preview"],
    ["plan/plan.route.ts", "get", "/:slug/items"],
];

const project = new Project({ skipAddingFilesFromTsConfig: true });

function middlewareNames(file: string, method: string, path: string): string[] {
    const source = project.addSourceFileAtPath(`${ROOT}/${file}`);
    const call = source.getDescendantsOfKind(SyntaxKind.CallExpression).find((candidate) => {
        const callee = candidate.getExpression();
        const [first] = candidate.getArguments();
        return Node.isPropertyAccessExpression(callee) && callee.getName() === method && first !== undefined && first.getText() === JSON.stringify(path);
    });
    if (!call) throw new Error(`route ${method} ${path} not found in ${file}`);
    return call.getArguments().slice(1).map((argument) => {
        if (Node.isIdentifier(argument)) {
            const initializer = argument.getDefinitionNodes().find(Node.isVariableDeclaration)?.getInitializer();
            if (initializer && Node.isCallExpression(initializer)) return initializer.getExpression().getText();
        }
        return Node.isCallExpression(argument) ? argument.getExpression().getText() : argument.getText();
    });
}

describe("rate limit on costly stock opname routes (S15, S22)", () => {
    for (const [file, method, path] of COSTLY) {
        test(`${method.toUpperCase()} ${path} runs requirePerm, then rateLimiter, then validate`, () => {
            const names = middlewareNames(file, method, path);

            const perm = names.indexOf("requirePerm");
            const limit = names.indexOf("rateLimiter");
            expect(perm).toBe(0);
            expect(limit).toBeGreaterThan(perm);
            const validate = names.indexOf("validate");
            if (validate !== -1) expect(limit).toBeLessThan(validate);
        });
    }
});
