import { Node, SyntaxKind, type CallExpression, type Symbol as MorphSymbol } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    productionSourceFiles,
    violation,
} from "./_shared.js";

type FunctionLike = Node & { getBody(): Node | undefined };

const MAX_DEPTH = 10;

// The declaring symbol of a name, through an import alias when needed (L075).
const resolvedSymbol = (node: Node | undefined): MorphSymbol | undefined => {
    const symbol = node?.getSymbol();
    return symbol?.isAlias() ? (symbol.getAliasedSymbol() ?? symbol) : symbol;
};

const isFunctionLike = (node: Node | undefined): node is FunctionLike =>
    Node.isArrowFunction(node) ||
    Node.isFunctionExpression(node) ||
    Node.isFunctionDeclaration(node) ||
    Node.isMethodDeclaration(node);

const unwrap = (node: Node): Node => {
    let current = node;
    while (Node.isParenthesizedExpression(current) || Node.isAsExpression(current) || Node.isNonNullExpression(current)) {
        current = current.getExpression();
    }
    return current;
};

// `x.catch(...)`: the rejection of the chain is handled.
const endsInCatch = (call: CallExpression): boolean => {
    const expr = call.getExpression();
    return Node.isPropertyAccessExpression(expr) && expr.getName() === "catch";
};

// The function bodies that a call may run: an inline function, or the declarations of the callee symbol.
const calleeFunctions = (call: CallExpression): FunctionLike[] => {
    const expr = unwrap(call.getExpression());
    if (isFunctionLike(expr)) return [expr];
    const name = Node.isIdentifier(expr)
        ? expr
        : Node.isPropertyAccessExpression(expr)
          ? expr.getNameNode()
          : undefined;
    const found: FunctionLike[] = [];
    for (const decl of resolvedSymbol(name)?.getDeclarations() ?? []) {
        const fn = Node.isVariableDeclaration(decl) ? decl.getInitializer() : decl;
        const target = fn === undefined ? undefined : unwrap(fn);
        if (isFunctionLike(target) && target.getBody() !== undefined) found.push(target);
    }
    return found;
};

// A node inside the `try` block of a `try` that has a `catch` clause, below `limit`.
const insideTryWithCatch = (node: Node, limit: Node): boolean => {
    let child: Node = node;
    for (let parent = node.getParent(); parent !== undefined && child !== limit; parent = parent.getParent()) {
        if (Node.isTryStatement(parent) && parent.getCatchClause() !== undefined && parent.getTryBlock() === child) {
            return true;
        }
        child = parent;
    }
    return false;
};

interface Hazard {
    node: Node;
    awaited: boolean;
}

// The promise-producing expressions of a function body: each `await` operand and each returned expression.
// In an async function, each `throw` is a rejection too (a rethrow in a `catch` included); it counts as an
// awaited non-call, so only a `try` with `catch` covers it. Nested functions have their own body and are skipped.
const hazards = (fn: FunctionLike): Hazard[] => {
    const body = fn.getBody();
    if (body === undefined) return [];
    const isAsync = Node.isAsyncable(fn) && fn.isAsync();
    const found: Hazard[] = [];
    const visit = (node: Node): void => {
        if (node !== body && isFunctionLike(node)) return;
        if (Node.isAwaitExpression(node)) found.push({ node: node.getExpression(), awaited: true });
        if (isAsync && Node.isThrowStatement(node)) found.push({ node, awaited: true });
        if (Node.isReturnStatement(node)) {
            const expr = node.getExpression();
            if (expr !== undefined) found.push({ node: expr, awaited: false });
        }
        node.forEachChild(visit);
    };
    if (Node.isBlock(body)) visit(body);
    else {
        found.push({ node: body, awaited: false });
        visit(body);
    }
    return found;
};

// An operand is safe when it cannot reject: its conditional branches are safe, or it ends in `.catch`, or it
// calls a safe function. An awaited non-call (a promise variable) is unsafe unless a `try` covers it; a
// returned non-call is a plain value. An `await` operand of a returned `await` is checked on its own.
const operandSafe = (operand: Node, awaited: boolean, stack: Set<Node>, depth: number): boolean => {
    const node = unwrap(operand);
    if (Node.isConditionalExpression(node)) {
        return (
            operandSafe(node.getWhenTrue(), awaited, stack, depth) &&
            operandSafe(node.getWhenFalse(), awaited, stack, depth)
        );
    }
    if (Node.isAwaitExpression(node)) return true;
    if (!Node.isCallExpression(node)) return !awaited;
    return endsInCatch(node) || callSafe(node, stack, depth);
};

const callSafe = (call: CallExpression, stack: Set<Node>, depth: number): boolean => {
    if (depth > MAX_DEPTH) return false;
    const fns = calleeFunctions(call);
    return fns.length > 0 && fns.every((fn) => functionSafe(fn, stack, depth + 1));
};

// Safe = every `await` and returned call of the body sits inside a `try` with `catch`, ends in `.catch`,
// or calls a safe function. A cycle counts as not safe.
const functionSafe = (fn: FunctionLike, stack: Set<Node>, depth: number): boolean => {
    if (stack.has(fn)) return false;
    stack.add(fn);
    try {
        return hazards(fn).every((h) => insideTryWithCatch(h.node, fn) || operandSafe(h.node, h.awaited, stack, depth));
    } finally {
        stack.delete(fn);
    }
};

// R012 — A floating `void <call>` must not reject (G06). In production code the call passes when it ends in
// `.catch(...)`, or when its callee (resolved by symbol through import aliases) catches its own errors:
// every `await` and returned call in the callee sits in a `try` with `catch`, ends in `.catch`, or calls
// another safe function. An unresolvable callee is a violation. An unhandled rejection ends the process.
export const r012: ConventionRule = {
    id: "R012",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of productionSourceFiles(project)) {
            for (const voided of sf.getDescendantsOfKind(SyntaxKind.VoidExpression)) {
                const unsafe: string[] = [];
                const check = (operand: Node): void => {
                    const node = unwrap(operand);
                    if (Node.isConditionalExpression(node)) {
                        check(node.getWhenTrue());
                        check(node.getWhenFalse());
                        return;
                    }
                    if (!Node.isCallExpression(node)) return;
                    if (endsInCatch(node) || callSafe(node, new Set(), 0)) return;
                    unsafe.push(node.getExpression().getText());
                };
                check(voided.getExpression());
                if (unsafe.length === 0) continue;
                violations.push(
                    violation(
                        "R012",
                        "error",
                        voided,
                        `'void ${unsafe.join(", ")}(...)' can reject with no handler (${sf
                            .getFilePath()
                            .replace(`${process.cwd()}/`, "")}:${voided.getStartLineNumber()}): ` +
                            "catch and log inside the callee (runBestEffort), or add .catch(...).",
                    ),
                );
            }
        }
        return violations;
    },
};
