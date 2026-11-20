import { describe, expect, test } from "bun:test";
import {
  MAX_SSO_CATALOG_DEPENDS_ON,
  MAX_SSO_CATALOG_KEYS,
  RequestSsoCatalogApplySchema,
  ResponseSsoCatalogApplySchema,
  ResponseSsoCatalogItemSchema,
  ResponseSsoCatalogPreviewSchema,
  ResponseSsoCatalogSchema,
  SSO_CATALOG_FORMAT,
  SsoCatalogManifestSchema,
  checkSsoCatalogManifest,
  type SsoCatalogManifestDTO,
} from "./catalog.schema.js";

// docs/modules/sso/api.md → "Manifest file" (BR24, BR25).
const item = (key: string, extra: Record<string, unknown> = {}) => ({
  key, description: "Lihat order", group: "Order", level: "view", depends_on: [] as string[], ...extra,
});
const manifest = (permissions: unknown[], extra: Record<string, unknown> = {}) => ({
  format: 1, app: "ecommerce", permissions, ...extra,
});
const parse = (value: unknown) => SsoCatalogManifestSchema.safeParse(value);
const parsed = (value: unknown): SsoCatalogManifestDTO => SsoCatalogManifestSchema.parse(value);
const reasons = (value: unknown, code = "ecommerce") => checkSsoCatalogManifest(parsed(value), code);

// N9 (be security F3): a control character in a label reaches logs and the UI, so the schema refuses it.
describe("control characters in description and group", () => {
  test("refuses a control character with the path of the field", () => {
    for (const field of ["description", "group"] as const) {
      for (const value of ["Lihat\u0007order", "Lihat\norder", "Lihat\torder", "Lihat\u0000order", "Lihat\u007forder", "Lihat\u009border"]) {
        const result = parse(manifest([item("ecommerce:order:read", { [field]: value })]));
        expect(result.success, `${field} ${JSON.stringify(value)}`).toBe(false);
        expect(result.error?.issues.some((issue) => issue.path.join(".") === `permissions.0.${field}`), `${field} ${JSON.stringify(value)}`).toBe(true);
      }
    }
  });

  test("still accepts plain text with spaces, punctuation, and non-ASCII letters", () => {
    expect(parse(manifest([item("ecommerce:order:read", { description: "Lihat pesanan (Rp) — é", group: "Pesanan & Retur" })])).success).toBe(true);
  });
});

describe("manifest shape", () => {
  test("accepts the example of api.md", () => {
    const result = parse(manifest([
      item("ecommerce:order:read"),
      item("ecommerce:order:refund", { description: "Refund order", level: "full", depends_on: ["ecommerce:order:read"] }),
    ]));
    expect(result.success).toBe(true);
    expect(SSO_CATALOG_FORMAT).toBe(1);
  });

  test("format must be 1", () => {
    for (const format of [0, 2, "1", null]) expect(parse(manifest([], { format })).success, String(format)).toBe(false);
    expect(parse({ app: "ecommerce", permissions: [] }).success).toBe(false);
  });

  test("an empty catalog is valid", () => {
    expect(parse(manifest([])).success).toBe(true);
  });

  test("BR25: 200 keys pass and 201 keys fail", () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => item(`ecommerce:k${i}`));
    expect(MAX_SSO_CATALOG_KEYS).toBe(200);
    expect(parse(manifest(many(200))).success).toBe(true);
    expect(parse(manifest(many(201))).success).toBe(false);
  });

  test("description is 1 to 100 characters after trim, group is 1 to 50 (A-2)", () => {
    const ok = (extra: Record<string, unknown>) => parse(manifest([item("ecommerce:a", extra)])).success;
    expect(ok({ description: "x".repeat(100) })).toBe(true);
    expect(ok({ description: "x".repeat(101) })).toBe(false);
    expect(ok({ description: "   " })).toBe(false);
    expect(ok({ description: "" })).toBe(false);
    expect(ok({ group: "g".repeat(50) })).toBe(true);
    expect(ok({ group: "g".repeat(51) })).toBe(false);
    expect(ok({ group: "" })).toBe(false);
  });

  test("level is view, manage, or full", () => {
    for (const level of ["view", "manage", "full"]) expect(parse(manifest([item("ecommerce:a", { level })])).success, level).toBe(true);
    for (const level of ["admin", "VIEW", "", null]) expect(parse(manifest([item("ecommerce:a", { level })])).success, String(level)).toBe(false);
  });

  test("a key is at most 100 characters", () => {
    const longKey = `ecommerce:${"a".repeat(90)}`;
    expect(longKey).toHaveLength(100);
    expect(parse(manifest([item(longKey)])).success).toBe(true);
    expect(parse(manifest([item(`${longKey}a`)])).success).toBe(false);
  });

  test("depends_on holds at most 20 keys and defaults to an empty list", () => {
    const deps = (count: number) => Array.from({ length: count }, (_, i) => `ecommerce:d${i}`);
    expect(MAX_SSO_CATALOG_DEPENDS_ON).toBe(20);
    expect(parse(manifest([item("ecommerce:a", { depends_on: deps(20) })])).success).toBe(true);
    expect(parse(manifest([item("ecommerce:a", { depends_on: deps(21) })])).success).toBe(false);
    const { depends_on: _omit, ...withoutDeps } = item("ecommerce:a");
    expect(parsed(manifest([withoutDeps])).permissions[0]?.depends_on).toEqual([]);
  });
});

describe("checkSsoCatalogManifest: checks that need the client code", () => {
  test("a valid file has no reason", () => {
    expect(reasons(manifest([
      item("ecommerce:order:read"),
      item("ecommerce:order:refund", { level: "full", depends_on: ["ecommerce:order:read"] }),
    ]))).toEqual([]);
  });

  test("AC39: app must equal the client code", () => {
    const result = reasons(manifest([item("ecommerce:a")], { app: "other" }));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ path: ["app"], key: null });
  });

  test("AC39: every key needs the prefix of the client; the reason names the key and its index", () => {
    const result = reasons(manifest([item("ecommerce:a"), item("purchase:po:read"), item("ecommerceX:a")]));
    expect(result.map((r) => [r.key, r.path])).toEqual([
      ["purchase:po:read", ["permissions", 1, "key"]],
      ["ecommerceX:a", ["permissions", 2, "key"]],
    ]);
  });

  test("key characters: lowercase letters, digits, underscore, hyphen after the prefix", () => {
    for (const key of ["ecommerce:Order", "ecommerce:", "ecommerce::a", "ecommerce:a b", "ecommerce:a:", "ecommerce:à"]) {
      expect(reasons(manifest([item(key)])).map((r) => r.key), key).toEqual([key]);
    }
    for (const key of ["ecommerce:a", "ecommerce:order:read-all", "ecommerce:order_x:y9"]) {
      expect(reasons(manifest([item(key)])), key).toEqual([]);
    }
  });

  test("AC40: the access key of the client is not a catalog key", () => {
    const result = reasons(manifest([item("sso:ecommerce:access")]));
    expect(result.map((r) => r.key)).toEqual(["sso:ecommerce:access"]);
  });

  test("AC40: a duplicate key is refused once, on the second row", () => {
    const result = reasons(manifest([item("ecommerce:a"), item("ecommerce:b"), item("ecommerce:a")]));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ key: "ecommerce:a", path: ["permissions", 2, "key"] });
  });

  test("AC42: depends_on names a key of the same file", () => {
    const result = reasons(manifest([item("ecommerce:a", { depends_on: ["ecommerce:missing"] })]));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ key: "ecommerce:a", path: ["permissions", 0, "depends_on", 0] });
  });

  test("a key does not depend on itself", () => {
    const result = reasons(manifest([item("ecommerce:a", { depends_on: ["ecommerce:a"] })]));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ key: "ecommerce:a", path: ["permissions", 0, "depends_on", 0] });
  });

  test("a cycle of two or more keys is refused and the reason names the keys of the cycle", () => {
    const result = reasons(manifest([
      item("ecommerce:a", { depends_on: ["ecommerce:b"] }),
      item("ecommerce:b", { depends_on: ["ecommerce:c"] }),
      item("ecommerce:c", { depends_on: ["ecommerce:a"] }),
      item("ecommerce:d", { depends_on: ["ecommerce:a"] }),
    ]));
    expect(result.length).toBeGreaterThan(0);
    const named = new Set(result.map((r) => r.key));
    expect(named.has("ecommerce:a") && named.has("ecommerce:b") && named.has("ecommerce:c")).toBe(true);
    expect(named.has("ecommerce:d")).toBe(false);
  });

  test("a chain without a cycle passes", () => {
    expect(reasons(manifest([
      item("ecommerce:a"),
      item("ecommerce:b", { depends_on: ["ecommerce:a"] }),
      item("ecommerce:c", { depends_on: ["ecommerce:a", "ecommerce:b"] }),
    ]))).toEqual([]);
  });

  test("AC53: a client code with an underscore gives the prefix my_app:", () => {
    expect(reasons(manifest([item("my_app:report:read")], { app: "my_app" }), "my_app")).toEqual([]);
    expect(reasons(manifest([item("myapp:report:read")], { app: "my_app" }), "my_app").map((r) => r.key)).toEqual(["myapp:report:read"]);
  });

  test("a file with several faults returns every reason, not only the first", () => {
    const result = reasons(manifest([
      item("other:a"),
      item("ecommerce:b", { depends_on: ["ecommerce:zzz"] }),
      item("ecommerce:b"),
    ]));
    expect(result.map((r) => r.key)).toEqual(["other:a", "ecommerce:b", "ecommerce:b"]);
  });
});

describe("apply request", () => {
  test("carries the manifest and the catalog version of the preview", () => {
    const body = { manifest: manifest([item("ecommerce:a")]), catalog_version: 3 };
    expect(RequestSsoCatalogApplySchema.safeParse(body).success).toBe(true);
  });

  test("the version is a non-negative integer and is required", () => {
    const base = { manifest: manifest([]) };
    expect(RequestSsoCatalogApplySchema.safeParse(base).success).toBe(false);
    for (const catalog_version of [-1, 1.5, "1", null]) {
      expect(RequestSsoCatalogApplySchema.safeParse({ ...base, catalog_version }).success, String(catalog_version)).toBe(false);
    }
    expect(RequestSsoCatalogApplySchema.safeParse({ ...base, catalog_version: 0 }).success).toBe(true);
  });

  test("the manifest inside the body follows the manifest checks", () => {
    expect(RequestSsoCatalogApplySchema.safeParse({ manifest: manifest([], { format: 2 }), catalog_version: 0 }).success).toBe(false);
  });
});

describe("responses", () => {
  const row = { key: "ecommerce:a", description: "Lihat", group: "Order", level: "view", depends_on: [], retired_at: null };

  test("catalog item and catalog response carry the version and the update time", () => {
    expect(ResponseSsoCatalogItemSchema.safeParse(row).success).toBe(true);
    expect(ResponseSsoCatalogItemSchema.safeParse({ ...row, retired_at: "2026-11-20T10:00:00.000Z" }).success).toBe(true);
    expect(ResponseSsoCatalogItemSchema.safeParse({ ...row, id: "x" }).success).toBe(false);
    const catalog = { catalog_version: 2, catalog_updated_at: "2026-11-20T10:00:00.000Z", permissions: [row] };
    expect(ResponseSsoCatalogSchema.safeParse(catalog).success).toBe(true);
    expect(ResponseSsoCatalogSchema.safeParse({ ...catalog, catalog_updated_at: null }).success).toBe(true);
    const { catalog_version: _version, ...withoutVersion } = catalog;
    expect(ResponseSsoCatalogSchema.safeParse(withoutVersion).success).toBe(false);
  });

  test("preview response has the five lists, the unchanged flag, and the version it compared with", () => {
    const fields = { description: "Lihat", group: "Order", level: "view", depends_on: [] };
    const preview: Record<string, unknown> = {
      catalog_version: 4, unchanged: false,
      added: [{ key: "ecommerce:a", ...fields }],
      retired: [{ key: "ecommerce:b", ...fields }],
      removed: [{ key: "ecommerce:c", ...fields }],
      revived: [{ key: "ecommerce:d", ...fields }],
      changed: [{ key: "ecommerce:e", old: fields, new: { ...fields, level: "manage" } }],
    };
    expect(ResponseSsoCatalogPreviewSchema.safeParse(preview).success).toBe(true);
    expect(ResponseSsoCatalogPreviewSchema.safeParse({ ...preview, unchanged: undefined }).success).toBe(false);
    expect(ResponseSsoCatalogPreviewSchema.safeParse({ ...preview, changed: [{ key: "ecommerce:e", new: fields }] }).success).toBe(false);
    for (const list of ["added", "retired", "removed", "revived", "changed"]) {
      const { [list]: _drop, ...rest } = preview;
      expect(ResponseSsoCatalogPreviewSchema.safeParse(rest).success, list).toBe(false);
    }
  });

  test("apply response has the counts and the new version", () => {
    const applied = { catalog_version: 5, unchanged: false, added: 1, retired: 0, removed: 2, revived: 0, changed: 1 };
    expect(ResponseSsoCatalogApplySchema.safeParse(applied).success).toBe(true);
    expect(ResponseSsoCatalogApplySchema.safeParse({ ...applied, added: -1 }).success).toBe(false);
    expect(ResponseSsoCatalogApplySchema.safeParse({ ...applied, removed: 1.5 }).success).toBe(false);
    expect(ResponseSsoCatalogApplySchema.safeParse({ ...applied, catalog_version: undefined }).success).toBe(false);
  });
});
