import { describe, expect, test } from "bun:test";
import { appPrefixOf, registryKeysWithPrefix } from "./satellite.ts";
import { isValidPermissionKey } from "./permissions.ts";

// BR18: an access key `sso:<app>:access` names the prefix of the keys that ERP sends to that app.
describe("appPrefixOf", () => {
    test("returns the prefix of an access key", () => {
        expect(appPrefixOf("sso:drp:access")).toBe("drp:");
    });

    test("returns no prefix for a key that is not sso:<app>:access", () => {
        expect(appPrefixOf("drp:activity-log:read")).toBeNull();
        expect(appPrefixOf("sso:drp:read")).toBeNull();
        expect(appPrefixOf("sso::access")).toBeNull();
        expect(appPrefixOf("sso:a:b:access")).toBeNull();
        expect(appPrefixOf("")).toBeNull();
        expect(appPrefixOf(null)).toBeNull();
        expect(appPrefixOf(undefined)).toBeNull();
    });
});

describe("registryKeysWithPrefix", () => {
    test("returns the seven drp keys only", () => {
        expect(registryKeysWithPrefix("drp:").sort()).toEqual([
            "drp:activity-log:clean",
            "drp:activity-log:read",
            "drp:fg-grouping:read",
            "drp:finished-goods:read",
            "drp:integration:manage",
            "drp:integration:read",
            "drp:outlet:read",
            "drp:warehouse:read",
        ]);
    });

    test("returns nothing for an unknown or empty prefix", () => {
        expect(registryKeysWithPrefix("zzz:")).toEqual([]);
        expect(registryKeysWithPrefix("")).toEqual([]);
    });

    test("a key outside the registry, such as drp:old, is not returned and is not valid", () => {
        expect(registryKeysWithPrefix("drp:")).not.toContain("drp:old");
        expect(isValidPermissionKey("drp:old")).toBe(false);
    });
});
