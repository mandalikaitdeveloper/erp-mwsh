import { test, expect } from "vitest";
import { Project } from "ts-morph";
import { createF002, f002 } from "../../../scripts/conventions/f002-mutation-hook-naming.js";
import { F002_BASELINE } from "../../../scripts/conventions/f002-baseline.js";
import { rules } from "../../../scripts/conventions/index.js";

const HOOK_PATH = "/repo/apps/web/src/features/qc/issue/use.issue.ts";

const hooks = (code: string, path = HOOK_PATH): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile(path, code);
    return p;
};

const WRAPPED = `
import { useQCMutation } from "../incoming/qc-mutation";
export const useIssueCreate = () => useQCMutation({ mutationFn: async () => 1 });
`;

test("F002: flags a hook that wraps useQCMutation under a name that is not useForm* or useAction*", () => {
    const v = createF002(new Set()).check(hooks(WRAPPED));
    expect(v).toHaveLength(1);
    expect(v[0]!.rule).toBe("F002");
    expect(v[0]!.severity).toBe("error");
    expect(v[0]!.message).toContain("useIssueCreate");
});

test("F002: passes a wrapper hook named useForm* or useAction*", () => {
    const v = createF002(new Set()).check(
        hooks(`export const useFormIssue = () => useQCMutation({});
               export const useActionIssue = () => useCustomMutation({});`),
    );
    expect(v).toEqual([]);
});

test("F002: flags a hook that mixes useQuery with a mutation wrapper", () => {
    const v = createF002(new Set()).check(
        hooks(`export const useFormMixed = () => { const q = useQuery({}); const m = useQCMutation({}); return { q, m }; };`),
    );
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("useQuery");
});

test("F002: a baseline entry silences its hook", () => {
    const v = createF002(new Set(["src/features/qc/issue/use.issue.ts#useIssueCreate"])).check(hooks(WRAPPED));
    expect(v).toEqual([]);
});

test("F002: a stale baseline entry fails when the hook now has a valid name", () => {
    const v = createF002(new Set(["src/features/qc/issue/use.issue.ts#useIssueCreate"])).check(
        hooks(`export const useFormIssue = () => useQCMutation({});`),
    );
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("Stale");
});

test("F002: a stale baseline entry fails when the hook no longer exists", () => {
    const v = createF002(new Set(["src/features/qc/issue/use.issue.ts#useGone"])).check(
        hooks(`export const useFormIssue = () => useQCMutation({});`),
    );
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("Stale");
});

test("F002: the real baseline holds the 22 QC wrapper hooks and is registered", () => {
    expect(F002_BASELINE.size).toBe(22);
    expect(rules).toContain(f002);
});
