import { describe, expect, test } from "bun:test";
import { Node, Project, SyntaxKind } from "ts-morph";

// Rate limits skip under NODE_ENV=test (L190), so a real 429 cannot run here. This test reads the route file and
// proves the badge count registers a rateLimiter middleware, after requireAnyPerm and before the handler (S22, SEC-2).
const ROOT = "src/modules/application/warehouse/my-tasks";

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

describe("rate limit on the Perlu Tindakan Saya badge count (S22, SEC-2)", () => {
    test("GET /count runs requireAnyPerm, then rateLimiter, then the handler", () => {
        const names = middlewareNames("my-tasks.route.ts", "get", "/count");

        expect(names.indexOf("requireAnyPerm")).toBe(0);
        const limit = names.indexOf("rateLimiter");
        expect(limit).toBeGreaterThan(0);
        expect(limit).toBeLessThan(names.length - 1);
    });
});
