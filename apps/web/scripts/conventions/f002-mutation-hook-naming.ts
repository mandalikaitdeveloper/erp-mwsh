import { SyntaxKind, type Node, type Project } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    hookFiles,
    exportedFns,
    violation,
} from "./_shared.js";

const callsMatching = (node: Node, calleeName: string): boolean => {
    let found = false;
    node.forEachDescendant((n) => {
        const call = n.asKind(SyntaxKind.CallExpression);
        if (call && call.getExpression().getText() === calleeName) found = true;
    });
    return found;
};

// Hooks exempt from F002: deliberate "trigger + poll progress" compound
// hooks for long-running BullMQ jobs (sheet resync-all). Each combines a
// mutation (start the job) with a polled useQuery (progress bar) in one
// hook so the drawer UI gets both from a single call — not accidental
// READ/WRITE mixing. Each entry must carry a one-line reason.
const F002_EXEMPT = new Set<string>([
    // useFGResyncAll / useRMResyncAll / useSupplierResyncAll / useFragranceResyncAll:
    // mutation starts the resync-all BullMQ job; the same hook polls
    // getResyncAllStatus() so the drawer shows live progress without a second
    // hook call at every call site. (decided 2026-07-16)
    "useFGResyncAll",
    "useRMResyncAll",
    "useSupplierResyncAll",
    "useFragranceResyncAll",
]);

/**
 * F002 enforces frontend-query-hooks' "Pisah strict: READ / WRITE / ACTION"
 * rule: a single exported hook must not mix useQuery and useMutation in the
 * same function body. An earlier version of this rule tried to enforce a
 * naming convention (Form/Action verb-prefix), but the real codebase
 * consistently uses use[Entity]Form / use[Entity]Actions, entity-first, and
 * several legitimate ACTION hooks use a domain verb instead of "Action" at
 * all (useFGSheetSync, useAdjustFGStock, useRefreshExchangeRates) — no
 * naming pattern covers all of them without false positives. This mixing
 * check is the mechanically precise version of the same underlying rule.
 */
export const f002: ConventionRule = {
    id: "F002",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of hookFiles(project)) {
            for (const fn of exportedFns(sf)) {
                if (F002_EXEMPT.has(fn.name)) continue;
                const hasQuery = callsMatching(fn.node, "useQuery");
                const hasMutation = callsMatching(fn.node, "useMutation");
                if (hasQuery && hasMutation) {
                    violations.push(
                        violation(
                            "F002",
                            "error",
                            fn.node,
                            `Hook '${fn.name}' calls both useQuery and useMutation — split READ and WRITE into separate hooks (see frontend-query-hooks 5-way split)`,
                        ),
                    );
                }
            }
        }
        return violations;
    },
};
