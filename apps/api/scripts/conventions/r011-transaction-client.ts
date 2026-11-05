import { Node, SyntaxKind, type CallExpression, type ParameterDeclaration } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    productionSourceFiles,
    violation,
} from "./_shared.js";

const TRANSACTION_CLIENT_TYPE = /\bTransactionClient\b/;

// The parameters of the function a call resolves to, through an import alias when needed.
const calleeParameters = (call: CallExpression): ParameterDeclaration[] | undefined => {
    const expr = call.getExpression();
    const name = Node.isIdentifier(expr)
        ? expr
        : Node.isPropertyAccessExpression(expr)
          ? expr.getNameNode()
          : undefined;
    let symbol = name?.getSymbol();
    if (symbol?.isAlias()) symbol = symbol.getAliasedSymbol() ?? symbol;
    for (const decl of symbol?.getDeclarations() ?? []) {
        const fn = Node.isVariableDeclaration(decl) ? decl.getInitializer() : decl;
        if (
            Node.isArrowFunction(fn) ||
            Node.isFunctionDeclaration(fn) ||
            Node.isFunctionExpression(fn) ||
            Node.isMethodDeclaration(fn)
        ) {
            return fn.getParameters();
        }
    }
    return undefined;
};

// R011 — A function that may join a caller's transaction takes `db: Prisma.TransactionClient = prisma`
// (A05). Inside `prisma.$transaction(async (tx) => …)`, a call that omits that argument, or passes the
// global `prisma`, compiles but runs outside the transaction (D03). A direct `prisma.<model>` or
// `prisma.$queryRaw` call in the callback does the same. Calls resolve through the type checker.
export const r011: ConventionRule = {
    id: "R011",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of productionSourceFiles(project)) {
            for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
                const access = call.getExpression().asKind(SyntaxKind.PropertyAccessExpression);
                if (access?.getName() !== "$transaction") continue;
                const callback = call.getArguments()[0];
                if (!Node.isArrowFunction(callback) && !Node.isFunctionExpression(callback)) continue;
                const txName = callback.getParameters()[0]?.getName();
                if (txName === undefined) continue;

                const globalClientUse = (node: Node, target: Node): boolean => {
                    const receiver = target
                        .asKind(SyntaxKind.PropertyAccessExpression)
                        ?.getExpression()
                        .getText();
                    if (receiver === undefined || !/^prisma\b/.test(receiver)) return false;
                    violations.push(
                        violation(
                            "R011",
                            "error",
                            node,
                            `Panggilan prisma global di dalam $transaction berjalan di luar transaksi — pakai '${txName}'.`,
                        ),
                    );
                    return true;
                };

                callback.forEachDescendant((node) => {
                    const tagged = node.asKind(SyntaxKind.TaggedTemplateExpression);
                    if (tagged) {
                        globalClientUse(tagged, tagged.getTag());
                        return;
                    }
                    const inner = node.asKind(SyntaxKind.CallExpression);
                    if (!inner || globalClientUse(inner, inner.getExpression())) return;

                    const params = calleeParameters(inner);
                    const index =
                        params?.findIndex((p) =>
                            TRANSACTION_CLIENT_TYPE.test(p.getTypeNode()?.getText() ?? ""),
                        ) ?? -1;
                    if (index < 0) return;
                    const arg = inner.getArguments()[index]?.getText();
                    if (arg === undefined || arg === "prisma" || arg === "undefined") {
                        violations.push(
                            violation(
                                "R011",
                                "error",
                                inner,
                                `Argumen TransactionClient ke-${index + 1} hilang atau prisma global — kirim '${txName}' agar ikut transaksi.`,
                            ),
                        );
                    }
                });
            }
        }
        return violations;
    },
};
