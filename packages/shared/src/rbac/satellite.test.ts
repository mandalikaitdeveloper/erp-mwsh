import { describe, expect, test } from "bun:test";
import { appPrefixOf, isReservedSsoClientCode, registryKeysWithPrefix, ssoAccessKeyOf } from "./satellite.ts";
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

// AC53, BR6 (review r1 F2): the parser accepts the full client code format, underscore included.
describe("appPrefixOf with a client code", () => {
    test("accepts lowercase letters, digits, and underscore", () => {
        expect(appPrefixOf("sso:my_app:access")).toBe("my_app:");
        expect(appPrefixOf("sso:app2:access")).toBe("app2:");
        expect(appPrefixOf("sso:ecommerce:access")).toBe("ecommerce:");
    });

    test("refuses uppercase, hyphen, and any other character", () => {
        for (const key of ["sso:My_App:access", "sso:my-app:access", "sso:my app:access", "sso:my.app:access", "sso:my_app:access "]) {
            expect(appPrefixOf(key), key).toBeNull();
        }
    });
});

describe("ssoAccessKeyOf", () => {
    test("builds the access key of a client code and round-trips with appPrefixOf", () => {
        expect(ssoAccessKeyOf("drp")).toBe("sso:drp:access");
        expect(ssoAccessKeyOf("my_app")).toBe("sso:my_app:access");
        expect(appPrefixOf(ssoAccessKeyOf("my_app"))).toBe("my_app:");
    });
});

// BR23, AC37: a code that equals the first segment of a static registry key cannot name a satellite app.
describe("isReservedSsoClientCode", () => {
    test("purchase, sso, and system are reserved", () => {
        for (const code of ["purchase", "sso", "system", "inventory", "master", "qc"]) expect(isReservedSsoClientCode(code), code).toBe(true);
    });

    test("a code that is not the first segment of a registry key is free", () => {
        for (const code of ["ecommerce", "my_app", "pos_main", "purchas", "purchase_x"]) expect(isReservedSsoClientCode(code), code).toBe(false);
    });

    test("sso stays reserved without a static sso key in the registry", () => {
        expect(isReservedSsoClientCode("sso")).toBe(true);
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
