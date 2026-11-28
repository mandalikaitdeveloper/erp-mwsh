import { Node, SyntaxKind, type CallExpression, type ObjectLiteralExpression, type SourceFile } from "ts-morph";
import type { ConventionRule, Violation } from "./_shared.js";
import { R014_BASELINE, type R014BaselineEntry } from "./r014-baseline.js";

// R014 — H01 list envelope (ADR 0022, L348). A paged list response schema is `zPaginated(...)`
// from `lib/paginated.ts`, or a derivation of it. In `packages/shared/src` (tests, `*.frozen.ts`, and
// `lib/paginated.ts` excluded) the rule fails:
// (a) a `z.object({ … })` literal whose keys include `items` and `total`;
// (b) an object literal that is not a `z.object` argument but holds `items`, `total`, and `page`
//     (a local paging helper such as a function that returns the envelope shape);
// (c) a spread of a same-file helper object that holds `total` and `page` next to `items`. The
//     list schema and the helper declaration each give a hit.
// (d) a `z.object(helper(…))` call whose callee name is a (b) helper of any file: the list that uses it.
// A request body with `items` and no `total` passes. Known hits sit in `r014-baseline.ts`.
// A baseline entry without a hit is an error.

const ZOD_OBJECT_FACTORIES = new Set(["object", "strictObject", "looseObject"]);
const MAX_SPREAD_DEPTH = 5;

const displayPath = (file: SourceFile): string => file.getFilePath().replace(`${process.cwd()}/`, "");

const isExcluded = (file: SourceFile): boolean => {
  const path = file.getFilePath();
  return (
    !path.includes("/src/") ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) ||
    path.endsWith(".frozen.ts") ||
    path.endsWith("/src/lib/paginated.ts")
  );
};

/** `z.object(…)`, `z.strictObject(…)`, or `z.looseObject(…)`. */
const isZodFactoryCall = (call: CallExpression): boolean => {
  const callee = call.getExpression();
  return (
    Node.isPropertyAccessExpression(callee) &&
    callee.getExpression().getText() === "z" &&
    ZOD_OBJECT_FACTORIES.has(callee.getName())
  );
};

/** The literal is the first argument of a zod object factory. */
const isZodObjectArgument = (literal: ObjectLiteralExpression): boolean => {
  const call = literal.getParent();
  return Node.isCallExpression(call) && call.getArguments()[0] === literal && isZodFactoryCall(call);
};

const unwrapObjectLiteral = (node: Node | undefined): ObjectLiteralExpression | undefined => {
  let current = node;
  while (current && (Node.isAsExpression(current) || Node.isParenthesizedExpression(current) || Node.isSatisfiesExpression(current))) {
    current = current.getExpression();
  }
  return current && Node.isObjectLiteralExpression(current) ? current : undefined;
};

interface Spread {
  name: string;
  literal: ObjectLiteralExpression;
  declaration: Node;
}

/** The same-file object literal that a spread identifier points to, or `undefined`. */
const resolveSpread = (file: SourceFile, expression: Node): Spread | undefined => {
  if (!Node.isIdentifier(expression)) return undefined;
  const declaration = file.getVariableDeclaration(expression.getText());
  const literal = unwrapObjectLiteral(declaration?.getInitializer());
  return declaration && literal ? { name: expression.getText(), literal, declaration } : undefined;
};

/** Direct keys plus the keys of same-file spread helpers. `spreads` collects each resolved helper of the top literal. */
const collectKeys = (
  file: SourceFile,
  literal: ObjectLiteralExpression,
  spreads: Spread[] | null,
  depth = 0,
): Set<string> => {
  const keys = new Set<string>();
  for (const property of literal.getProperties()) {
    if (Node.isSpreadAssignment(property)) {
      const spread = depth < MAX_SPREAD_DEPTH ? resolveSpread(file, property.getExpression()) : undefined;
      if (!spread) continue;
      spreads?.push(spread);
      for (const key of collectKeys(file, spread.literal, null, depth + 1)) keys.add(key);
      continue;
    }
    if (Node.isPropertyAssignment(property) || Node.isShorthandPropertyAssignment(property) || Node.isMethodDeclaration(property)) {
      keys.add(property.getName().replace(/^["']|["']$/g, ""));
    }
  }
  return keys;
};

/** The outermost top-level declaration around a node: the baseline symbol. */
const topLevelSymbol = (node: Node): string => {
  let symbol = "<top-level>";
  for (let current: Node | undefined = node; current && !Node.isSourceFile(current); current = current.getParent()) {
    if (Node.isVariableDeclaration(current)) symbol = current.getName();
    else if (Node.isFunctionDeclaration(current) && current.getName()) symbol = current.getName() ?? symbol;
  }
  return symbol;
};

interface Hit {
  file: SourceFile;
  symbol: string;
  line: number;
  message: string;
}

const collectHits = (file: SourceFile): Hit[] => {
  const hits: Hit[] = [];
  const seen = new Set<string>();
  const push = (hit: Hit): void => {
    const key = `${hit.line}:${hit.symbol}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push(hit);
  };
  for (const literal of file.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression)) {
    const spreads: Spread[] = [];
    const keys = collectKeys(file, literal, spreads);
    const symbol = topLevelSymbol(literal);
    const line = literal.getStartLineNumber();
    if (isZodObjectArgument(literal)) {
      if (keys.has("items") && keys.has("total")) {
        push({
          file,
          symbol,
          line,
          message: `'${symbol}' is a hand-written list envelope (z.object with items and total): use zPaginated(item, query) from lib/paginated (H01, ADR 0022)`,
        });
      }
    } else if (keys.has("items") && keys.has("total") && keys.has("page")) {
      push({
        file,
        symbol,
        line,
        message: `'${symbol}' builds a local list envelope (items, total, page): use zPaginated from lib/paginated (H01, ADR 0022)`,
      });
    }
    const hasItems = literal
      .getProperties()
      .some((property) => (Node.isPropertyAssignment(property) || Node.isShorthandPropertyAssignment(property)) && property.getName() === "items");
    if (!hasItems) continue;
    for (const spread of spreads) {
      const helperKeys = collectKeys(file, spread.literal, null);
      if (helperKeys.has("total") && helperKeys.has("page")) {
        push({
          file,
          symbol: spread.name,
          line: spread.declaration.getStartLineNumber(),
          message: `'${spread.name}' is a local paging helper (total and page spread next to items): use zPaginated from lib/paginated (H01, ADR 0022)`,
        });
      }
    }
  }
  return hits;
};

/** The baseline path is repo-relative, so match the end of the absolute path: independent of the working directory. */
/** (d): `z.object(helper(…))` where `helper` is a name of a (b) hit in any file. */
const collectHelperCallHits = (file: SourceFile, helperNames: Set<string>): Hit[] => {
  const hits: Hit[] = [];
  for (const call of file.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const argument = call.getArguments()[0];
    if (!argument || !Node.isCallExpression(argument) || !isZodFactoryCall(call)) continue;
    const callee = argument.getExpression();
    if (!Node.isIdentifier(callee) || !helperNames.has(callee.getText())) continue;
    const symbol = topLevelSymbol(call);
    hits.push({
      file,
      symbol,
      line: call.getStartLineNumber(),
      message: `'${symbol}' is a hand-written list envelope (z.object of ${callee.getText()}(…)): use zPaginated(item, query) from lib/paginated (H01, ADR 0022)`,
    });
  }
  return hits;
};

const matchesEntry = (hit: Hit, entry: R014BaselineEntry): boolean =>
  hit.symbol === entry.symbol && hit.file.getFilePath().endsWith(`/${entry.file}`);

export const makeR014 = (baseline: R014BaselineEntry[]): ConventionRule => ({
  id: "R014",
  severity: "error",
  check: (project) => {
    const files = project.getSourceFiles().filter((file) => !isExcluded(file));
    const base = files.flatMap(collectHits);
    const helperNames = new Set(
      base.filter((hit) => hit.message.includes("builds a local list envelope")).map((hit) => hit.symbol),
    );
    const hits = [...base, ...files.flatMap((file) => collectHelperCallHits(file, helperNames))];
    const matched = new Set<R014BaselineEntry>();
    const violations: Violation[] = [];
    for (const hit of hits) {
      const entry = baseline.find((candidate) => matchesEntry(hit, candidate));
      if (entry) {
        matched.add(entry);
        continue;
      }
      violations.push({ rule: "R014", severity: "error", file: displayPath(hit.file), line: hit.line, message: hit.message });
    }
    for (const entry of baseline) {
      if (matched.has(entry)) continue;
      violations.push({
        rule: "R014",
        severity: "error",
        file: entry.file,
        line: 1,
        message: `Baseline entry '${entry.symbol}' matches no hit any more: remove it from r014-baseline.ts`,
      });
    }
    return violations;
  },
});

export const r014: ConventionRule = makeR014(R014_BASELINE);
