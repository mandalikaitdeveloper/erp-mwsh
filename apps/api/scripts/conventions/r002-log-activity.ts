import { SyntaxKind, type Node, type Project } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    controllerFiles,
    exportedFns,
    routeFiles,
    violation,
} from "./_shared.js";

const MUTATION_VERBS = new Set(["post", "put", "patch", "delete"]);

// Handlers exempt from R002: mutation-verb endpoints that legitimately do not
// audit-log. Each entry must carry a reason.
const R002_EXEMPT = new Set<string>([
    // refreshHandler: token rotation is high-frequency and no LogActivities enum
    // value fits (CREATE/UPDATE/DELETE/CLEAN/LOGIN/LOGOUT). Session events are
    // audited at login/logout instead. (decided 2026-06-19)
    "refreshHandler",
    // enqueueCleanHandler: only enqueues a job; the real mutation and CLEAN audit
    // log happen in the worker processor. (decided 2026-06-19)
    "enqueueCleanHandler",
    // previewHandler (rm-import, fg-import): dry-run POST that writes only to Redis cache,
    // not to any DB entity. No audit-log enum value fits a preview/validation action. (decided 2026-07-01)
    "previewHandler",
    // enqueueHandler: only queues the Forecast job; the worker writes the CREATE
    // audit after the Forecast transaction succeeds. (decided 2026-07-30)
    "enqueueHandler",
]);

// Collect handler identifiers registered under a mutating HTTP verb in routes,
// e.g. `userRoute.post("/", validate(...), createHandler)` => "createHandler".
const mutationHandlerNames = (project: Project): Set<string> => {
    const names = new Set<string>();
    for (const sf of routeFiles(project)) {
        sf.forEachDescendant((node) => {
            const call = node.asKind(SyntaxKind.CallExpression);
            if (!call) return;
            const pae = call
                .getExpression()
                .asKind(SyntaxKind.PropertyAccessExpression);
            if (!pae || !MUTATION_VERBS.has(pae.getName())) return;
            const args = call.getArguments();
            const last = args[args.length - 1];
            if (last && last.getKind() === SyntaxKind.Identifier) {
                names.add(last.getText());
            }
        });
    }
    return names;
};

const callsLogActivity = (fnNode: Node): boolean => {
    let found = false;
    fnNode.forEachDescendant((n) => {
        const call = n.asKind(SyntaxKind.CallExpression);
        if (!call) return;
        const name = call.getExpression().getText();
        if (name === "logActivity" || name === "logActivityFor") found = true;
    });
    return found;
};

// R002 — every controller handler registered under POST/PUT/PATCH/DELETE must
// call logActivity (or logActivityFor) in its body.
export const r002: ConventionRule = {
    id: "R002",
    severity: "error",
    check: (project) => {
        const mutators = mutationHandlerNames(project);
        const violations: Violation[] = [];
        for (const sf of controllerFiles(project)) {
            for (const fn of exportedFns(sf)) {
                if (!mutators.has(fn.name)) continue;
                if (R002_EXEMPT.has(fn.name)) continue;
                if (!callsLogActivity(fn.node)) {
                    violations.push(
                        violation(
                            "R002",
                            "error",
                            fn.node,
                            `Handler mutasi '${fn.name}' wajib panggil logActivity sebelum return`,
                        ),
                    );
                }
            }
        }
        return violations;
    },
};
