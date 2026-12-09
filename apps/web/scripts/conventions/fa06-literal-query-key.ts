import { Node, SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule } from "./_shared.js";
import { type Finding, applyBaseline, finding, relPath, webProductionFiles } from "./_baseline.js";
import { FA06_BASELINE } from "./fa06-baseline.js";

// Calls that DEFINE a query: the key belongs to a `*.queries.ts` factory.
const DEFINING = new Set([
    "useQuery",
    "useInfiniteQuery",
    "useSuspenseQuery",
    "useSuspenseInfiniteQuery",
    "useQueries",
    "queryOptions",
    "infiniteQueryOptions",
]);
// Calls that ADDRESS the cache: the key root must be a constant of a factory.
const ADDRESSING = new Set([
    "invalidateQueries",
    "refetchQueries",
    "cancelQueries",
    "removeQueries",
    "resetQueries",
    "setQueryData",
    "setQueriesData",
    "getQueryData",
    "findAll",
]);

const calleeName = (node: Node): string | undefined => {
    const expr = node.asKind(SyntaxKind.CallExpression)?.getExpression();
    if (expr === undefined) return undefined;
    return Node.isPropertyAccessExpression(expr) ? expr.getName() : expr.getText();
};

const isLiteral = (node: Node | undefined): boolean =>
    node !== undefined &&
    (Node.isStringLiteral(node) ||
        Node.isNoSubstitutionTemplateLiteral(node) ||
        Node.isTemplateExpression(node));

/** The key array starts with a string: `["unit", ...]`. */
const hasLiteralRoot = (key: Node | undefined): boolean => {
    if (key === undefined) return false;
    if (isLiteral(key)) return true;
    const array = key.asKind(SyntaxKind.ArrayLiteralExpression);
    return array !== undefined && isLiteral(array.getElements()[0]);
};

export const collectFa06 = (project: Project): Finding[] => {
    const findings: Finding[] = [];
    for (const sf of webProductionFiles(project)) {
        const path = relPath(sf);
        if (path.endsWith(".queries.ts")) continue;

        for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
            const name = calleeName(call);
            if (name === undefined) continue;
            const first = call.getArguments()[0];
            const keyProp = first
                ?.asKind(SyntaxKind.ObjectLiteralExpression)
                ?.getProperty("queryKey")
                ?.asKind(SyntaxKind.PropertyAssignment);
            const key = keyProp?.getInitializer();

            if (DEFINING.has(name) && key !== undefined) {
                const array = key.asKind(SyntaxKind.ArrayLiteralExpression);
                if (array !== undefined || isLiteral(key)) {
                    findings.push(
                        finding(
                            "FA06",
                            "error",
                            keyProp!,
                            `${path}::${name}`,
                            `'${name}' defines an inline queryKey — move queryKey and queryFn into the feature's *.queries.ts factory (FA06)`,
                        ),
                    );
                }
            } else if (ADDRESSING.has(name)) {
                const target = key ?? (key === undefined ? first : undefined);
                if (hasLiteralRoot(target)) {
                    findings.push(
                        finding(
                            "FA06",
                            "error",
                            call,
                            `${path}::${name}`,
                            `'${name}' uses a string literal as the query key — use the root constant of the factory (FA06)`,
                        ),
                    );
                }
            }
        }
    }
    return findings;
};

// FA06 — `queryKey` and `queryFn` live in `*.queries.ts` factories; cache calls use factory roots.
export const makeFa06 = (baseline: readonly string[]): ConventionRule => ({
    id: "FA06",
    severity: "error",
    check: (project) => applyBaseline("FA06", "fa06-baseline.ts", collectFa06(project), baseline),
});

export const fa06 = makeFa06(FA06_BASELINE);
