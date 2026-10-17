import { describe, expect, test } from "bun:test";
import {
    compareSnapshots,
    expectedPermissions,
    isLocalDatabaseUrl,
    parseSnapshot,
    type AccountAccess,
} from "../../../scripts/rbac-migration-snapshot.js";

const row = (account_id: string, permissions: string[], is_system = false, email = `${account_id}@x`): AccountAccess => ({
    account_id,
    email,
    is_system,
    permissions,
});

describe("expectedPermissions", () => {
    test("adds system:role:manage for a holder of system:position:manage", () => {
        expect(expectedPermissions(["system:position:manage", "a:b:c"])).toEqual(["a:b:c", "system:position:manage", "system:role:manage"]);
        expect(expectedPermissions(["a:b:c"])).toEqual(["a:b:c"]);
    });
});

describe("compareSnapshots", () => {
    test("equal snapshots have no difference, independent of order and duplicates", () => {
        const before = [row("a1", ["x:y:z", "a:b:c"]), row("a2", [])];
        const after = [row("a2", []), row("a1", ["a:b:c", "x:y:z", "a:b:c"])];
        expect(compareSnapshots(before, after)).toEqual([]);
    });

    test("accepts the documented changes: system list emptied, system:role:manage added", () => {
        const before = [row("sys", ["a:b:c", "x:y:z"], true), row("mgr", ["system:position:manage"])];
        const after = [row("sys", [], true), row("mgr", ["system:position:manage", "system:role:manage"])];
        expect(compareSnapshots(before, after)).toEqual([]);
    });

    test("reports a lost key, a gained key, a missing system:role:manage and an is_system change", () => {
        const before = [row("lost", ["a:b:c", "x:y:z"]), row("gain", ["a:b:c"]), row("mgr", ["system:position:manage"]), row("flag", [], true)];
        const after = [row("lost", ["a:b:c"]), row("gain", ["a:b:c", "q:r:s"]), row("mgr", ["system:position:manage"]), row("flag", [], false)];
        const reasons = compareSnapshots(before, after).map((d) => `${d.account_id}: ${d.reason}`);
        // Sorted by account_id: flag, gain, lost, mgr.
        expect(reasons).toHaveLength(4);
        expect(reasons[0]).toStartWith("flag: is_system");
        expect(reasons[1]).toStartWith("gain: permissions");
        expect(reasons[2]).toStartWith("lost: permissions");
        expect(reasons[3]).toStartWith("mgr: permissions");
    });

    test("reports a missing, an extra and a changed-email account", () => {
        const before = [row("gone", []), row("mail", [], false, "old@x")];
        const after = [row("mail", [], false, "new@x"), row("new", [])];
        expect(compareSnapshots(before, after)).toEqual([
            { account_id: "gone", reason: "missing after migration" },
            { account_id: "mail", reason: "email old@x -> new@x" },
            { account_id: "new", reason: "not present before migration" },
        ]);
    });
});

describe("parseSnapshot", () => {
    test("accepts the snapshot shape and rejects anything else", () => {
        expect(parseSnapshot([row("a1", ["a:b:c"])], "before")).toEqual([row("a1", ["a:b:c"])]);
        expect(() => parseSnapshot({ rows: [] }, "before")).toThrow("before: expected a JSON array");
        expect(() => parseSnapshot([{ account_id: "a1", email: "a@x", is_system: "no", permissions: [] }], "after")).toThrow("after[0]");
    });
});

describe("isLocalDatabaseUrl", () => {
    test("accepts localhost, 127.0.0.1 and the IPv6 loopback; refuses other hosts", () => {
        expect(isLocalDatabaseUrl("postgresql://u@localhost:5432/x")).toBe(true);
        expect(isLocalDatabaseUrl("postgresql://u@127.0.0.1:5432/x")).toBe(true);
        expect(isLocalDatabaseUrl("postgresql://u@[::1]:5432/x")).toBe(true);
        expect(isLocalDatabaseUrl("postgresql://u@db.example.com:5432/x")).toBe(false);
        expect(isLocalDatabaseUrl("postgresql://u@[::2]:5432/x")).toBe(false);
    });
});
