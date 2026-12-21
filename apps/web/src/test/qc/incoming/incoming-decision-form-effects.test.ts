import { describe, expect, it } from "vitest";
import { Node, Project, SyntaxKind } from "ts-morph";

// FT05 (CODE review fe r4, F24): no effect of "Cek Kualitas" starts a plan read. A version choice reads in the handler of the user's
// action (the choice, the tick, "Tampilkan Rencana Terbaru") or in the restore of the entries. The machine gates have no FT05 check:
// an effect that calls a function that reads cannot be found without a call graph, so this test names the reads of this hook.
const HOOK = "src/features/qc/incoming/use.incoming-decision-form.ts";
/** The functions of the hook that start a SPECIAL or a VISUAL plan read, and the read of the plan hook itself. */
const READS = new Set(["choose", "chooseSpecial", "confirmKept", "read"]);

const effectReads = (path: string): string[] => {
  const file = new Project({ skipAddingFilesFromTsConfig: true }).addSourceFileAtPath(path);
  return file.getDescendantsOfKind(SyntaxKind.CallExpression)
    .filter((call) => call.getExpression().getText() === "useEffect")
    .flatMap((effect) => {
      const body = effect.getArguments()[0];
      if (!body) return [];
      return body.getDescendants()
        .filter((node) => Node.isIdentifier(node) && READS.has(node.getText()))
        .map((node) => `line ${node.getStartLineNumber()}: ${node.getText()}`);
    });
};

describe("the effects of the Cek Kualitas form", () => {
  it("F24 start no plan read: the reads run in the user's handlers and in the restore", () => {
    expect(effectReads(HOOK)).toEqual([]);
  });
});
