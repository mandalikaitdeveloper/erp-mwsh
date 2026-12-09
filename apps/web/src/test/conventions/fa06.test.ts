import { test, expect } from "vitest";
import { makeFa06 } from "../../../scripts/conventions/fa06-literal-query-key.js";
import { project } from "./_fixture.js";

const HOOK = "src/features/unit/use.unit.ts";

test("FA06: flags an inline queryKey in a useQuery definition of a hook", () => {
    const p = project({
        [HOOK]: `export const useUnit = () => useQuery({ queryKey: ["unit", "list"], queryFn: () => 1 });`,
    });
    const v = makeFa06([]).check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.rule).toBe("FA06");
});

test("FA06: flags a literal-root key in invalidateQueries, refetchQueries, setQueryData", () => {
    const p = project({
        [HOOK]: `
            qc.invalidateQueries({ queryKey: ["unit"], type: "all" });
            qc.refetchQueries({ queryKey: ["unit", id] });
            qc.setQueryData(["unit", id], data);`,
    });
    expect(makeFa06([]).check(p)).toHaveLength(3);
});

test("FA06: passes a root constant and a factory key in invalidateQueries", () => {
    const p = project({
        [HOOK]: `
            qc.invalidateQueries({ queryKey: [UNIT_KEY], type: "all" });
            qc.invalidateQueries({ queryKey: [...unitKeys.all, "list"] });
            qc.setQueryData(unitKeys.detail(id), data);
            useQuery(unitQueries.list(q));`,
    });
    expect(makeFa06([]).check(p)).toEqual([]);
});

test("FA06: passes literal keys inside *.queries.ts factories and test files", () => {
    const p = project({
        "src/features/unit/unit.queries.ts": `export const q = queryOptions({ queryKey: ["unit", "list"], queryFn: f });`,
        "src/test/unit/a.test.ts": `qc.invalidateQueries({ queryKey: ["unit"] });`,
    });
    expect(makeFa06([]).check(p)).toEqual([]);
});

test("FA06: baseline hides a known literal key; a stale entry fails", () => {
    const p = project({ [HOOK]: `qc.invalidateQueries({ queryKey: ["unit"] });` });
    expect(makeFa06([`${HOOK}::invalidateQueries`]).check(p)).toEqual([]);
    const q = project({ [HOOK]: `qc.invalidateQueries({ queryKey: [UNIT_KEY] });` });
    const v = makeFa06([`${HOOK}::invalidateQueries`]).check(q);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("Stale baseline entry");
});
